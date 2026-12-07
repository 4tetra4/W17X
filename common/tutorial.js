(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : self;
  if (root.WhereTutorial) return;

  let counter = 0;
  const nextId = () => `wbbTut${Math.random().toString(36).slice(2, 7)}${(counter += 1)}`;
  const iconUrl = () => chrome.runtime.getURL("icons/vector_icon.svg");

  const ICONS = {
    shortlist: '<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="16" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>',
    hide: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>'
  };

  function page1Art() {
    const id = nextId();
    return `
    <svg class="wbb-tour-art" viewBox="0 0 492 212" role="img" aria-label="Animated preview showing how to shortlist and hide properties on search tiles and on a property page">
      <defs>
        <linearGradient id="${id}Tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#dfe8f2"/>
          <stop offset="52%" stop-color="#eceff4"/>
          <stop offset="100%" stop-color="#f3e9df"/>
        </linearGradient>
        <radialGradient id="${id}TileGlow" cx="24%" cy="22%" r="78%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.62"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="${id}Hero" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#dce6f0"/>
          <stop offset="55%" stop-color="#eaedf2"/>
          <stop offset="100%" stop-color="#f2e8de"/>
        </linearGradient>
        <linearGradient id="${id}Sub1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#e3ebf3"/>
          <stop offset="100%" stop-color="#f0f3f7"/>
        </linearGradient>
        <linearGradient id="${id}Sub2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#e1ece5"/>
          <stop offset="100%" stop-color="#eff4f0"/>
        </linearGradient>
        <linearGradient id="${id}Sub3" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f0eae2"/>
          <stop offset="100%" stop-color="#f7f3ee"/>
        </linearGradient>
        <linearGradient id="${id}Sub4" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#e6e9f3"/>
          <stop offset="100%" stop-color="#f2f3f8"/>
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="218" height="208" rx="10" class="wt-t-panel"/>
      <text x="16" y="20" class="wt-t-cap">ON PROPERTY TILES</text>
      <g class="wt-t-tile-body">
        <rect x="18" y="30" width="186" height="114" rx="9" fill="url(#${id}Tile)"/>
        <rect x="18" y="30" width="186" height="114" rx="9" fill="url(#${id}TileGlow)"/>
        <path d="M186 50.5c-4.2-3.2-6.5-5.1-6.5-7.6a3.4 3.4 0 0 1 6.5-1.4 3.4 3.4 0 0 1 6.5 1.4c0 2.5-2.3 4.4-6.5 7.6z" fill="rgba(24,24,27,0.34)" stroke="#ffffff" stroke-width="1.3"/>
        <circle cx="186" cy="72" r="10.5" class="wt-t-btn-sl"/>
        <g stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" fill="none">
          <line x1="184.5" y1="68.5" x2="191" y2="68.5"/>
          <line x1="184.5" y1="72" x2="191" y2="72"/>
          <line x1="184.5" y1="75.5" x2="189" y2="75.5"/>
          <line x1="181.2" y1="68.5" x2="181.3" y2="68.5"/>
          <line x1="181.2" y1="72" x2="181.3" y2="72"/>
          <line x1="181.2" y1="75.5" x2="181.3" y2="75.5"/>
        </g>
        <circle cx="186" cy="98" r="10.5" class="wt-t-btn-hd"/>
        <g stroke="#ffffff" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" fill="none">
          <path d="M180.6 98s2.1-3.5 5.4-3.5 5.4 3.5 5.4 3.5-2.1 3.5-5.4 3.5-5.4-3.5-5.4-3.5z"/>
          <line x1="181.2" y1="93.2" x2="190.8" y2="102.8"/>
        </g>
        <rect x="18" y="155" width="108" height="6" rx="3" class="wt-t-line"/>
        <rect x="176" y="155" width="28" height="6" rx="3" class="wt-t-line-lt"/>
        <rect x="18" y="167" width="76" height="4.5" rx="2.2" class="wt-t-line-lt"/>
        <rect x="18" y="180" width="54" height="6" rx="3" class="wt-t-line-dk"/>
      </g>
      <rect x="17.5" y="29.5" width="187" height="115" rx="9.5" class="wt-t-tile-glow"/>
      <g class="wt-t-tag-sl">
        <rect x="26" y="119" width="66" height="17" rx="8.5" fill="#ff8c00"/>
        <text x="59" y="130.5" font-size="8.2" font-weight="700" fill="#ffffff" text-anchor="middle">Shortlisted</text>
      </g>
      <g class="wt-t-tag-hd">
        <rect x="26" y="38" width="48" height="17" rx="8.5" fill="#18181b"/>
        <text x="50" y="49.5" font-size="8.2" font-weight="700" fill="#ffffff" text-anchor="middle">Hidden</text>
      </g>
      <circle cx="186" cy="72" r="10" class="wt-t-rip-sl"/>
      <circle cx="186" cy="98" r="10" class="wt-t-rip-hd"/>
      <g class="wt-t-tile-cur">
        <path d="M188 73 L188 87 L191.5 83.8 L194.1 89.2 L196.2 88.2 L193.7 82.9 L198.4 82.9 Z" class="wt-t-cursor"/>
      </g>
      <rect x="232" y="2" width="258" height="208" rx="10" class="wt-t-panel"/>
      <text x="246" y="20" class="wt-t-cap">ON PROPERTY PAGES</text>
      <rect x="246" y="32" width="152" height="7" rx="3.5" class="wt-t-line"/>
      <rect x="244" y="46" width="66" height="22" rx="6" class="wt-t-pg-sl-bg"/>
      <g class="wt-t-pg-sl-fg" stroke-width="1.4" stroke-linecap="round" fill="none">
        <line x1="255" y1="53.5" x2="262" y2="53.5"/>
        <line x1="255" y1="57" x2="262" y2="57"/>
        <line x1="255" y1="60.5" x2="260" y2="60.5"/>
        <line x1="252" y1="53.5" x2="252.1" y2="53.5"/>
        <line x1="252" y1="57" x2="252.1" y2="57"/>
        <line x1="252" y1="60.5" x2="252.1" y2="60.5"/>
        <text x="266" y="60.2" stroke="none" font-size="8.6" font-weight="600" text-decoration="underline">Shortlist</text>
      </g>
      <rect x="313" y="46" width="52" height="22" rx="6" class="wt-t-pg-hd-bg"/>
      <g stroke="#27272a" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <path d="M320 57s2-3.2 5-3.2 5 3.2 5 3.2-2 3.2-5 3.2-5-3.2-5-3.2z"/>
        <line x1="320.6" y1="52.6" x2="329.4" y2="61.4"/>
      </g>
      <text x="334" y="60.2" font-size="8.6" font-weight="600" fill="#27272a" text-decoration="underline">Hide</text>
      <text x="380" y="60.2" font-size="8.2" font-weight="500" fill="#a1a1aa">Share</text>
      <text x="415" y="60.2" font-size="8.2" font-weight="500" fill="#a1a1aa">Save</text>
      <g class="wt-t-pg-hero">
        <rect x="244" y="76" width="114" height="114" rx="7" fill="url(#${id}Hero)"/>
        <rect x="244" y="76" width="114" height="114" rx="7" fill="url(#${id}TileGlow)"/>
        <rect x="363" y="76" width="54" height="54" rx="5" fill="url(#${id}Sub1)"/>
        <rect x="422" y="76" width="54" height="54" rx="5" fill="url(#${id}Sub2)"/>
        <rect x="363" y="136" width="54" height="54" rx="5" fill="url(#${id}Sub3)"/>
        <rect x="422" y="136" width="54" height="54" rx="5" fill="url(#${id}Sub4)"/>
      </g>
      <rect x="243.5" y="75.5" width="233" height="115" rx="7.5" class="wt-t-pg-glow"/>
      <circle cx="277" cy="57" r="9" class="wt-t-rip-sl"/>
      <circle cx="339" cy="57" r="9" class="wt-t-rip-hd"/>
      <g class="wt-t-pg-cur">
        <path d="M276 59 L276 73 L279.5 69.8 L282.1 75.2 L284.2 74.2 L281.7 68.9 L286.4 68.9 Z" class="wt-t-cursor"/>
      </g>
    </svg>`;
  }

  function page2Art() {
    const id = nextId();
    const icon = iconUrl();
    return `
    <svg class="wbb-tour-art" viewBox="0 0 492 212" role="img" aria-label="Animated preview: click the Extensions puzzle icon, pin WhereB&amp;B, click the WhereB&amp;B icon that appears in the toolbar, then click Shortlisted Properties">
      <defs>
        <clipPath id="${id}Win"><rect x="2" y="2" width="488" height="208" rx="10"/></clipPath>
      </defs>
      <rect x="2" y="2" width="488" height="208" rx="10" class="wt-t-panel"/>
      <g clip-path="url(#${id}Win)">
        <rect x="2" y="2" width="488" height="36" class="wt-t2-bar"/>
        <line x1="2" y1="38.5" x2="490" y2="38.5" class="wt-t2-bar-line"/>
        <rect x="14" y="10" width="238" height="20" rx="10" class="wt-t2-omni"/>
        <rect x="23.5" y="19.2" width="7" height="5.6" rx="1.3" class="wt-t2-lock"/>
        <path d="M25.1 19.2v-1.5a1.9 1.9 0 0 1 3.8 0v1.5" class="wt-t2-lock-arc"/>
        <text x="36" y="23.3" class="wt-t2-url">airbnb.com</text>
        <rect x="14" y="50" width="109" height="66" rx="7" fill="#e7edf4"/>
        <rect x="14" y="122" width="74" height="5" rx="2.5" class="wt-t-line"/>
        <rect x="14" y="131" width="48" height="4" rx="2" class="wt-t-line-lt"/>
        <rect x="131" y="50" width="109" height="66" rx="7" fill="#efe9e2"/>
        <rect x="131" y="122" width="80" height="5" rx="2.5" class="wt-t-line"/>
        <rect x="131" y="131" width="52" height="4" rx="2" class="wt-t-line-lt"/>
        <rect x="248" y="50" width="109" height="66" rx="7" fill="#e5eee8"/>
        <rect x="248" y="122" width="70" height="5" rx="2.5" class="wt-t-line"/>
        <rect x="248" y="131" width="44" height="4" rx="2" class="wt-t-line-lt"/>
        <rect x="365" y="50" width="109" height="66" rx="7" fill="#ebe8f2"/>
        <rect x="365" y="122" width="76" height="5" rx="2.5" class="wt-t-line"/>
        <rect x="365" y="131" width="50" height="4" rx="2" class="wt-t-line-lt"/>
        <path d="M14 153a7 7 0 0 1 7-7h95a7 7 0 0 1 7 7v56.5H14z" fill="#f1e8e6"/>
        <path d="M131 153a7 7 0 0 1 7-7h95a7 7 0 0 1 7 7v56.5H131z" fill="#e6eef0"/>
        <path d="M248 153a7 7 0 0 1 7-7h95a7 7 0 0 1 7 7v56.5H248z" fill="#f0ecdf"/>
        <path d="M365 153a7 7 0 0 1 7-7h95a7 7 0 0 1 7 7v56.5H365z" fill="#e7ebf3"/>
      </g>
      <rect x="384" y="9.5" width="21" height="21" rx="10.5" class="wt-t2-tb-bg"/>
      <g class="wt-t2-tb-icon"><image x="385.5" y="11" width="18" height="18" href="${icon}"/></g>
      <rect x="410" y="9.5" width="21" height="21" rx="10.5" class="wt-t2-pz-bg"/>
      <path transform="translate(413.6 13.7) scale(0.55)" class="wt-t2-pz" d="M20.5 11H19V7c0-1.1-.9-2-2-2h-4V3.5C13 2.12 11.88 1 10.5 1S8 2.12 8 3.5V5H4c-1.1 0-1.99.9-1.99 2v3.8H3.5c1.49 0 2.7 1.21 2.7 2.7s-1.21 2.7-2.7 2.7H2V20c0 1.1.9 2 2 2h3.8v-1.5c0-1.49 1.21-2.7 2.7-2.7 1.49 0 2.7 1.21 2.7 2.7V22H17c1.1 0 2-.9 2-2v-4h1.5c1.38 0 2.5-1.12 2.5-2.5S21.88 11 20.5 11z"/>
      <circle cx="446" cy="20" r="7" class="wt-t2-avatar"/>
      <circle cx="470" cy="15.5" r="1.3" class="wt-t2-dot"/>
      <circle cx="470" cy="20" r="1.3" class="wt-t2-dot"/>
      <circle cx="470" cy="24.5" r="1.3" class="wt-t2-dot"/>
      <g class="wt-t2-menu">
        <rect x="286" y="44" width="190" height="104" rx="10" class="wt-t2-sheet"/>
        <text x="298" y="62" class="wt-t2-h">Extensions</text>
        <line x1="286" y1="70.5" x2="476" y2="70.5" class="wt-t-rule"/>
        <rect x="292" y="76" width="178" height="30" rx="7" class="wt-t2-row"/>
        <image x="300" y="82" width="18" height="18" href="${icon}"/>
        <text x="326" y="94.6" class="wt-t2-name">WhereB&amp;B</text>
        <circle cx="452" cy="91" r="10" class="wt-t2-pin-btn"/>
        <g class="wt-t2-pin-turn"><path transform="translate(446 85) scale(0.5)" class="wt-t2-pin" d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/></g>
        <circle cx="305" cy="125" r="8" class="wt-t2-ghost"/>
        <rect x="322" y="122.5" width="72" height="5" rx="2.5" class="wt-t-line-lt"/>
        <circle cx="452" cy="125" r="7" class="wt-t2-ghost-pin"/>
      </g>
      <g class="wt-t2-popup">
        <rect x="176" y="44" width="228" height="160" rx="10" class="wt-t2-sheet"/>
        <rect x="184" y="52" width="212" height="22" rx="6" fill="#f1f2f5"/>
        <rect x="186.5" y="54.5" width="67" height="17" rx="5" fill="#ffffff" stroke="#e4e4e7" stroke-width="0.7"/>
        <text x="220" y="66" class="wt-t2-tab is-active">WhereB&amp;B</text>
        <text x="290" y="66" class="wt-t2-tab">New2Me</text>
        <text x="360.5" y="66" class="wt-t2-tab">Settings</text>
        <rect x="184" y="80" width="212" height="24" rx="6" fill="#fafafa" stroke="#efeff1"/>
        <text x="193" y="95.2" class="wt-t2-label">Enable filtering</text>
        <rect x="366" y="86" width="22" height="12" rx="6" fill="#18181b"/>
        <circle cx="382" cy="92" r="4.2" fill="#ffffff"/>
        <rect x="184" y="110" width="103" height="86" rx="8" fill="#fafafa" stroke="#e4e4e7"/>
        <rect x="192" y="118" width="16" height="16" rx="4.5" fill="#f1f2f5"/>
        <circle cx="199.3" cy="125.3" r="3.5" fill="none" stroke="#52525b" stroke-width="1.2"/>
        <line x1="201.9" y1="127.9" x2="204.3" y2="130.3" stroke="#52525b" stroke-width="1.2" stroke-linecap="round"/>
        <text x="192" y="148" class="wt-t2-card-title">Amenity Filters</text>
        <rect x="192" y="155" width="66" height="4" rx="2" class="wt-t-line-lt"/>
        <rect x="192" y="163" width="46" height="4" rx="2" class="wt-t-line-lt"/>
        <text x="192" y="186" class="wt-t2-card-meta">600+ options</text>
        <rect x="293" y="110" width="103" height="86" rx="8" class="wt-t2-sl-card"/>
        <rect x="301" y="118" width="16" height="16" rx="4.5" fill="#fff4e5"/>
        <g stroke="#d97706" stroke-width="1.3" stroke-linecap="round">
          <line x1="305.5" y1="122.8" x2="313" y2="122.8"/>
          <line x1="305.5" y1="126.1" x2="313" y2="126.1"/>
          <line x1="305.5" y1="129.4" x2="311" y2="129.4"/>
        </g>
        <rect x="354" y="119.5" width="34" height="13" rx="6.5" fill="#ff8c00"/>
        <text x="371" y="128.6" class="wt-t2-saved">saved</text>
        <text x="301" y="147" class="wt-t2-card-title is-strong">Shortlisted</text>
        <text x="301" y="157" class="wt-t2-card-title is-strong">Properties</text>
        <text x="301" y="168.5" class="wt-t2-card-meta is-dark">Compare &amp; trips</text>
        <text x="301" y="186" class="wt-t2-card-link">Open table &rarr;</text>
      </g>
      <rect x="14" y="178" width="158" height="22" rx="11" class="wt-t2-pill"/>
      <g class="wt-t2-step wt-t2-step-1"><circle cx="26" cy="189" r="7" class="wt-t2-num-bg"/><text x="26" y="191.8" class="wt-t2-num">1</text><text x="38" y="191.9" class="wt-t2-step-text">Click the puzzle icon</text></g>
      <g class="wt-t2-step wt-t2-step-2"><circle cx="26" cy="189" r="7" class="wt-t2-num-bg"/><text x="26" y="191.8" class="wt-t2-num">2</text><text x="38" y="191.9" class="wt-t2-step-text">Pin WhereB&amp;B</text></g>
      <g class="wt-t2-step wt-t2-step-3"><circle cx="26" cy="189" r="7" class="wt-t2-num-bg"/><text x="26" y="191.8" class="wt-t2-num">3</text><text x="38" y="191.9" class="wt-t2-step-text">Click the WhereB&amp;B icon</text></g>
      <g class="wt-t2-step wt-t2-step-4"><circle cx="26" cy="189" r="7" class="wt-t2-num-bg"/><text x="26" y="191.8" class="wt-t2-num">4</text><text x="38" y="191.9" class="wt-t2-step-text">Click Shortlisted Properties</text></g>
      <circle cx="420.5" cy="20" r="9" class="wt-t2-rip wt-t2-rip-1"/>
      <circle cx="452" cy="91" r="9" class="wt-t2-rip wt-t2-rip-2"/>
      <circle cx="394.5" cy="20" r="9" class="wt-t2-rip wt-t2-rip-3"/>
      <circle cx="367" cy="140" r="12" class="wt-t2-rip wt-t2-rip-4"/>
      <g class="wt-t2-cursor"><g class="wt-t2-press"><path d="M0 0 L0 14 L3.4 10.9 L6 16.2 L8.1 15.2 L5.6 10 L10.2 10 Z" class="wt-t-cursor"/></g></g>
    </svg>`;
  }

  function page1Html(headingId) {
    const safeId = headingId ? String(headingId).replace(/[^\w-]/g, "") : "";
    return `
      <h2 class="wbb-tour-title"${safeId ? ` id="${safeId}"` : ""}>Shortlist and hide properties</h2>
      <p class="wbb-tour-sub">Save favorites to compare later, and hide listings you want to skip while browsing Airbnb.</p>
      <div class="wbb-tour-stage">${page1Art()}</div>
      <ul class="wbb-tour-points">
        <li class="wbb-tour-point">
          <span class="wbb-tour-badge is-shortlist" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">${ICONS.shortlist}</svg></span>
          <span><b>Shortlist:</b> Click the list button on any search tile or at the top of a property page to save and highlight it.</span>
        </li>
        <li class="wbb-tour-point">
          <span class="wbb-tour-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS.hide}</svg></span>
          <span><b>Hide property:</b> Click the crossed-eye button on any tile or property page to hide or fade out listings you want to skip.</span>
        </li>
      </ul>`;
  }

  root.WhereTutorial = Object.freeze({ page1Art, page2Art, page1Html });
})();
