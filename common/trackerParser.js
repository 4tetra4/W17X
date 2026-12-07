(function (root) {
  if (root.WhereTrackerParser) return;

  const Model = () => root.WhereModel;

  const DEFERRED_SCRIPT_RE = /<script[^>]*\bid=["']data-deferred-state[^"']*["'][^>]*>([\s\S]*?)<\/script>/gi;
  const JSON_SCRIPT_RE = /<script[^>]*\btype=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const NEW_BADGE_RE = /^(?:new|new listing|nieuw|neu|nouveau|nuevo|novo|nuovo|új|nowość|nové|ny|nytt|uusi|yeni)$/i;
  const RELAXED_SECTION_RE = /\b(?:similar[_\s-]?price|relaxed|flexible[_\s-]?date|other[_\s-]?dates|outside|nearby|split[_\s-]?stay|extend[_\s-]?your)\b/i;
  const NO_MATCH_RE = /\b(?:no exact matches|0 stays|0 homes|0 places|0 results)\b/i;
  const TOTAL_QUAL_RE = /\b(?:total|for\s+\d+\s+nights?|insgesamt|au total|en total|in totale|no total|totaal|összesen|łącznie|celkem)\b/i;
  const NIGHT_QUAL_RE = /\b(?:night|per night|noche|nuit|nacht|noite|notte|éjszaka|noc|natt|nat|yö|gece)\b/i;
  const NIGHTS_X_RE = /(\d{1,3})\s*(?:nights?|noches?|nuits?|nächte|noites?|notti)\s*[x×]\s*(.+)$/i;

  function decodeBase64(str) {
    if (!str || typeof str !== "string") return "";
    try {
      return atob(str);
    } catch (e) {
      return "";
    }
  }

  function decodeListingId(raw) {
    if (!raw) return null;
    const str = String(raw).trim();
    if (/^\d{3,25}$/.test(str)) return str;
    const decoded = decodeBase64(str);
    if (decoded) {
      const m = decoded.match(/:(\d{3,25})$/) || decoded.match(/(\d{4,25})/);
      if (m) return m[1];
    }
    const direct = str.match(/(\d{5,25})/);
    return direct ? direct[1] : null;
  }

  function unescapeMinimal(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed;
    return trimmed
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }

  function extractJsonBlobs(html) {
    const blobs = [];
    if (!html || typeof html !== "string") return blobs;
    let match;
    DEFERRED_SCRIPT_RE.lastIndex = 0;
    while ((match = DEFERRED_SCRIPT_RE.exec(html)) !== null) {
      try {
        const parsed = JSON.parse(unescapeMinimal(match[1]));
        if (parsed && typeof parsed === "object") blobs.push(parsed);
      } catch (e) {}
    }
    if (blobs.length > 0) return blobs;
    JSON_SCRIPT_RE.lastIndex = 0;
    while ((match = JSON_SCRIPT_RE.exec(html)) !== null) {
      if (!match[1] || (!match[1].includes("niobeClientData") && !match[1].includes("staysSearch"))) continue;
      try {
        const parsed = JSON.parse(unescapeMinimal(match[1]));
        if (parsed && typeof parsed === "object") blobs.push(parsed);
      } catch (e) {}
    }
    return blobs;
  }

  function collectSearchPayloads(blobs) {
    const payloads = [];
    for (const blob of blobs) {
      const queues = [blob.niobeClientData, blob.niobeMinimalClientData].filter(Array.isArray);
      for (const list of queues) {
        for (const entry of list) {
          if (!Array.isArray(entry) || entry.length < 2) continue;
          const key = String(entry[0] || "");
          const val = entry[1];
          const res = val && val.data && val.data.presentation && val.data.presentation.staysSearch && val.data.presentation.staysSearch.results;
          if (res && (key.startsWith("StaysSearch:") || Array.isArray(res.searchResults))) {
            payloads.push({ cacheKey: key, results: res });
          }
        }
      }
      if (payloads.length === 0 && blob.data && blob.data.presentation && blob.data.presentation.staysSearch && blob.data.presentation.staysSearch.results) {
        payloads.push({ cacheKey: "", results: blob.data.presentation.staysSearch.results });
      }
    }
    return payloads;
  }

  function extractPageTitle(results) {
    const sections =
      results &&
      results.sectionConfiguration &&
      results.sectionConfiguration.pageTitleSections &&
      results.sectionConfiguration.pageTitleSections.sections;
    if (Array.isArray(sections)) {
      for (const sec of sections) {
        const sd = sec && sec.sectionData;
        if (!sd) continue;
        const text = sd.structuredTitle || sd.title || sd.subtitle || "";
        if (text) return String(text).trim();
      }
    }
    return "";
  }

  function parseReportedCount(titleText) {
    if (!titleText) return null;
    if (NO_MATCH_RE.test(titleText)) return 0;
    if (/over\s*1[.,\s]?000|1[.,\s]?000\+/i.test(titleText)) return 1000;
    const m = titleText.replace(/[\u00a0\u202f]/g, " ").match(/(\d[\d,.]*)\s*(?:homes?|places?|stays?|properties|listings?|unterkünfte|logements?|alojamientos?|alloggi)/i);
    if (!m) return null;
    const digits = parseInt(m[1].replace(/[.,\s]/g, ""), 10);
    return isFinite(digits) ? digits : null;
  }

  function parseRating(item, badgeTexts) {
    const raw = String(item.avgRatingLocalized || item.avgRatingA11yLabel || "").trim();
    const hasNewBadge = badgeTexts.some(b => NEW_BADGE_RE.test(b.trim()));
    if (NEW_BADGE_RE.test(raw) || /\bnew\s+listing\b/i.test(raw)) {
      return { rating: null, reviewCount: 0, isNewListing: true };
    }
    const m = raw.match(/(\d[.,]\d{1,2})\s*(?:\((\d[\d.,\s]*)\))?/);
    if (m) {
      const rating = parseFloat(m[1].replace(",", "."));
      const reviews = m[2] ? parseInt(m[2].replace(/[.,\s]/g, ""), 10) : null;
      return {
        rating: isFinite(rating) && rating > 0 && rating <= 5 ? rating : null,
        reviewCount: reviews != null && isFinite(reviews) ? reviews : null,
        isNewListing: reviews === 0 || hasNewBadge
      };
    }
    return {
      rating: null,
      reviewCount: hasNewBadge ? 0 : null,
      isNewListing: hasNewBadge
    };
  }

  function parsePricing(item, stayNights) {
    const M = Model();
    const parseAmt = M ? M.parseAmount : v => parseFloat(String(v || "").replace(/[^0-9.]/g, "")) || null;
    const curOf = M ? M.currencyOf : () => "";
    const fmtAmt = M ? M.formatAmount : (n, c) => (n != null ? `${c || ""}${Math.round(n)}` : null);

    const sdp = item.structuredDisplayPrice || item.structuredStayDisplayPrice || {};
    const pLine = sdp.primaryLine || sdp.pricePrimaryLine || {};
    const sLine = sdp.secondaryLine || sdp.priceSecondaryLine || {};

    const primaryStr = pLine.discountedPrice || pLine.price || "";
    const originalStr = pLine.originalPrice || "";
    const primaryQual = `${pLine.qualifier || ""} ${pLine.shortQualifier || ""} ${pLine.accessibilityLabel || ""}`;
    const secondaryStr = sLine.price || sLine.discountedPrice || "";
    const secondaryQual = `${sLine.qualifier || ""} ${sLine.accessibilityLabel || ""}`;

    let totalPrice = null;
    let totalFormatted = null;
    let nightlyPrice = null;
    let nightlyFormatted = null;
    let nights = stayNights > 0 ? stayNights : 0;
    let currency = curOf(primaryStr) || curOf(secondaryStr) || curOf(originalStr) || "";

    const groups = (sdp.explanationData && sdp.explanationData.priceDetails) || [];
    if (Array.isArray(groups)) {
      for (const grp of groups) {
        const items = (grp && grp.items) || [];
        for (const line of items) {
          if (!line) continue;
          const desc = String(line.description || "");
          const pStr = String(line.priceString || "");
          if (!currency && pStr) currency = curOf(pStr);
          const nx = desc.match(NIGHTS_X_RE);
          if (nx) {
            const nCount = parseInt(nx[1], 10);
            const nRate = parseAmt(nx[2]);
            if (nCount > 0 && !nights) nights = nCount;
            if (nRate && !nightlyPrice) {
              nightlyPrice = nRate;
              nightlyFormatted = fmtAmt(Math.round(nRate), currency || curOf(nx[2]));
            }
          }
          if (line.__typename === "HighlightExplanationLineItem" || /\b(?:total|price after discount)\b/i.test(desc)) {
            const tVal = parseAmt(pStr);
            if (tVal) {
              totalPrice = tVal;
              totalFormatted = pStr.trim();
            }
          }
        }
      }
    }

    const pAmt = parseAmt(primaryStr);
    const sAmt = parseAmt(secondaryStr);
    const forNightsMatch = primaryQual.match(/\bfor\s+(\d{1,3})\s+nights?\b/i);
    if (forNightsMatch && !nights) nights = parseInt(forNightsMatch[1], 10);

    if (pAmt) {
      if (TOTAL_QUAL_RE.test(primaryQual)) {
        if (!totalPrice) {
          totalPrice = pAmt;
          totalFormatted = primaryStr.trim();
        }
      } else if (NIGHT_QUAL_RE.test(primaryQual)) {
        if (!nightlyPrice) {
          nightlyPrice = pAmt;
          nightlyFormatted = primaryStr.trim();
        }
      } else if (stayNights > 0) {
        if (!totalPrice) {
          totalPrice = pAmt;
          totalFormatted = primaryStr.trim();
        }
      } else if (!nightlyPrice) {
        nightlyPrice = pAmt;
        nightlyFormatted = primaryStr.trim();
      }
    }

    if (sAmt) {
      if (TOTAL_QUAL_RE.test(secondaryQual) && !totalPrice) {
        totalPrice = sAmt;
        totalFormatted = secondaryStr.trim().replace(/\s*total.*$/i, "").trim() || fmtAmt(Math.round(sAmt), currency);
      } else if (NIGHT_QUAL_RE.test(secondaryQual) && !nightlyPrice) {
        nightlyPrice = sAmt;
        nightlyFormatted = secondaryStr.trim();
      }
    }

    const effectiveNights = nights > 0 ? nights : 1;
    if (totalPrice && !nightlyPrice && effectiveNights > 0) {
      nightlyPrice = Math.round((totalPrice / effectiveNights) * 100) / 100;
      nightlyFormatted = fmtAmt(Math.round(nightlyPrice), currency);
    } else if (nightlyPrice && !totalPrice && nights > 0) {
      totalPrice = Math.round(nightlyPrice * nights * 100) / 100;
      totalFormatted = fmtAmt(Math.round(totalPrice), currency);
    }

    if (totalPrice && !totalFormatted) totalFormatted = fmtAmt(Math.round(totalPrice), currency);
    if (nightlyPrice && !nightlyFormatted) nightlyFormatted = fmtAmt(Math.round(nightlyPrice), currency);

    return {
      totalPrice,
      totalFormatted,
      nightlyPrice,
      nightlyFormatted,
      originalFormatted: originalStr ? originalStr.trim() : null,
      currency,
      nights: nights || stayNights || 0
    };
  }

  function isRelaxedMarker(item) {
    if (!item || typeof item !== "object") return false;
    const type = String(item.__typename || "");
    if (type.includes("SplitStay") || type.includes("Carousel")) return true;
    const header =
      (item.sectionHeader && (item.sectionHeader.title || item.sectionHeader.subtitle)) ||
      item.sectionId ||
      item.collectionTitle ||
      "";
    if (header && RELAXED_SECTION_RE.test(String(header))) return true;
    return false;
  }

  function parseListingItem(item, stayNights) {
    if (!item || typeof item !== "object") return null;
    const dsl = item.demandStayListing || {};
    const legacy = item.listing || {};
    const rawId =
      decodeListingId(dsl.id) ||
      decodeListingId(legacy.id) ||
      decodeListingId(item.listingParamOverrides && item.listingParamOverrides.id);
    if (!rawId) return null;

    const coord = (dsl.location && dsl.location.coordinate) || legacy.coordinate || {};
    const lat = Number(coord.latitude ?? item.latitude);
    const lng = Number(coord.longitude ?? item.longitude);
    const hasPos = isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

    const badgeTexts = Array.isArray(item.badges)
      ? item.badges.map(b => (b && typeof b === "object" ? b.text || b.loggingContext?.badgeType || "" : String(b || ""))).filter(Boolean)
      : [];

    const ratingInfo = parseRating(item, badgeTexts);
    const pricing = parsePricing(item, stayNights);

    const title = String(item.title || legacy.roomType || legacy.propertyType || "Property").trim();
    const localizedName =
      (item.nameLocalized && item.nameLocalized.localizedStringWithTranslationPreference) ||
      (dsl.description && dsl.description.name && dsl.description.name.localizedStringWithTranslationPreference) ||
      item.subtitle ||
      item.name ||
      legacy.name ||
      "";

    const primaryLines =
      item.structuredContent && Array.isArray(item.structuredContent.primaryLine)
        ? item.structuredContent.primaryLine.map(x => (x && x.body ? String(x.body).trim() : "")).filter(Boolean)
        : [];

    const images = [];
    const pics = Array.isArray(item.contextualPictures) ? item.contextualPictures : [];
    for (const pic of pics) {
      const url = pic && (pic.picture || pic.xlPicture);
      if (url && typeof url === "string" && !images.includes(url)) {
        images.push(url);
        if (images.length >= 6) break;
      }
    }

    return {
      rawId,
      listingId: `listing_${rawId}`,
      title,
      subtitle: String(localizedName || primaryLines.join(" · ") || "").trim(),
      metaLine: primaryLines.join(" · "),
      roomTypeCategory: String(legacy.roomTypeCategory || item.roomTypeCategory || ""),
      lat: hasPos ? lat : null,
      lng: hasPos ? lng : null,
      position: hasPos ? `${lat.toFixed(5)},${lng.toFixed(5)}` : null,
      rating: ratingInfo.rating,
      reviewCount: ratingInfo.reviewCount,
      isNewListing: ratingInfo.isNewListing,
      badges: badgeTexts,
      images,
      imageUrl: images[0] || null,
      totalPrice: pricing.totalPrice,
      totalFormatted: pricing.totalFormatted,
      nightlyPrice: pricing.nightlyPrice,
      nightlyFormatted: pricing.nightlyFormatted,
      originalFormatted: pricing.originalFormatted,
      currency: pricing.currency,
      nights: pricing.nights
    };
  }

  function parseSearchHtml(html, options) {
    const opts = options || {};
    const stayNights = Number(opts.nights) || 0;
    if (!html || typeof html !== "string") {
      return { ok: false, blocked: false, error: "Empty response body received.", listings: [], pageCursors: [] };
    }

    const blobs = extractJsonBlobs(html);
    if (blobs.length === 0) {
      const challenge = /px-captcha|captcha-delivery|pardon our interruption|challenge-running/i.test(html);
      return {
        ok: false,
        blocked: challenge,
        error: challenge
          ? "Airbnb returned a verification page instead of search results."
          : "No embedded search state was found in the response HTML.",
        listings: [],
        pageCursors: []
      };
    }

    const payloads = collectSearchPayloads(blobs);
    if (payloads.length === 0) {
      return {
        ok: false,
        blocked: false,
        error: "Embedded state did not contain a staysSearch result payload.",
        listings: [],
        pageCursors: []
      };
    }

    const seenIds = new Set();
    const listings = [];
    let pageCursors = [];
    let nextPageCursor = null;
    let pageTitle = "";
    let reportedCount = null;
    let emptyExactMatches = false;

    for (const { results } of payloads) {
      if (!pageTitle) {
        pageTitle = extractPageTitle(results);
        reportedCount = parseReportedCount(pageTitle);
        if (reportedCount === 0 || NO_MATCH_RE.test(pageTitle)) {
          emptyExactMatches = true;
        }
      }
      const pInfo = results.paginationInfo || {};
      if (Array.isArray(pInfo.pageCursors) && pInfo.pageCursors.length > pageCursors.length) {
        pageCursors = pInfo.pageCursors.filter(Boolean);
      }
      if (!nextPageCursor && pInfo.nextPageCursor) {
        nextPageCursor = pInfo.nextPageCursor;
      }

      if (emptyExactMatches) continue;

      const rawItems = Array.isArray(results.searchResults) ? results.searchResults : [];
      for (const item of rawItems) {
        if (isRelaxedMarker(item)) break;
        if (!item || (!item.demandStayListing && !item.listing)) continue;
        if (item.relaxedFilterMessage || item.isRelaxedResult) continue;
        const parsed = parseListingItem(item, stayNights);
        if (!parsed || seenIds.has(parsed.listingId)) continue;
        seenIds.add(parsed.listingId);
        listings.push(parsed);
      }
    }

    return {
      ok: true,
      blocked: false,
      emptyExactMatches,
      pageTitle,
      reportedCount,
      pageCursors,
      nextPageCursor,
      listings
    };
  }

  root.WhereTrackerParser = {
    decodeListingId,
    parseSearchHtml
  };
})(typeof self !== "undefined" ? self : window);
