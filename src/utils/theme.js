export const defaultDark = {
  backgroundColor: "#000000",
  panelColor: "#1F150C",
  headerColor: "#1F150C",
  subnavColor: "#412D15",
  cardHeaderColor: "#412D15",
  textColor: "#E1DCC9",
  primaryColor: "#E1DCC9",
  fontFamily: "Inter, system-ui, -apple-system, sans-serif",
  borderRadius: "8px"
};

export const defaultLight = {
  backgroundColor: "#E1DCC9",
  panelColor: "#F4F0E4",
  headerColor: "#F4F0E4",
  subnavColor: "#D6CEB8",
  cardHeaderColor: "#D6CEB8",
  textColor: "#1F150C",
  primaryColor: "#412D15",
  fontFamily: "Inter, system-ui, -apple-system, sans-serif",
  borderRadius: "8px"
};

// Replace previous preset colors while preserving user customizations and typography.
const legacyColors = {
  backgroundColor: ['#0c0e14', '#f1f5f9', '#f7f1de', '#1c1713'],
  panelColor: ['#161922', '#161618', '#ffffff', '#fffcf3', '#27201a'],
  headerColor: ['#10121a', '#ffffff', '#fffcf3', '#27201a'],
  subnavColor: ['#141720', '#e2e8f0', '#f8fafc', '#ede6d2', '#33291f'],
  cardHeaderColor: ['#1e222f', '#1e1e22', '#f8fafc', '#ede6d2', '#33291f'],
  textColor: ['#f1f5f9', '#0f172a', '#f7f1de', '#4e220f'],
  primaryColor: ['#3b82f6', '#2563eb', '#9d6638', '#b0ba99']
};

export const migrateTheme = (theme, mode) => {
  const defaults = mode === 'light' ? defaultLight : defaultDark;
  const result = { ...defaults };
  if (!theme || typeof theme !== 'object' || Array.isArray(theme)) return result;
  for (const key of Object.keys(defaults)) {
    const value = theme[key];
    if (typeof value === 'string' && value && !legacyColors[key]?.includes(value.toLowerCase())) {
      result[key] = value;
    }
  }
  return result;
};

const buttonText = (color, isLight) => {
  if (!/^#[\da-f]{6}$/i.test(color)) return isLight ? '#F4F0E4' : '#000000';
  const channels = color.match(/[\da-f]{2}/gi).map(channel => parseInt(channel, 16) / 255);
  const [r, g, b] = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#F4F0E4';
};

export const getThemeCssVars = (theme, accessibility) => {
  const isLight = accessibility?.themeMode === 'light';
  const t = migrateTheme(theme, accessibility?.themeMode);
  return {
    '--bg-color': t.backgroundColor,
    '--panel-color': t.panelColor,
    '--panel-bg': t.panelColor,
    '--card-header-bg': t.cardHeaderColor,
    '--elevated-bg': isLight ? '#F4F0E4' : '#412D15',
    '--card-shadow': isLight ? '0 3px 12px rgba(31, 21, 12, 0.06)' : '0 4px 16px rgba(0, 0, 0, 0.3)',
    '--menu-shadow': isLight
      ? '0 2px 4px rgba(31, 21, 12, 0.06), 0 12px 32px rgba(31, 21, 12, 0.12)'
      : '0 4px 12px rgba(0, 0, 0, 0.3), 0 16px 40px rgba(0, 0, 0, 0.5)',
    '--card-radius': '16px',
    '--card-inner-radius': '8px',
    '--card-hover': isLight ? 'rgba(31, 21, 12, 0.05)' : 'rgba(225, 220, 201, 0.06)',
    '--input-bg': isLight ? '#D6CEB8' : '#412D15',
    '--header-bg': t.headerColor,
    '--subnav-bg': t.subnavColor,
    '--text-color': t.textColor,
    '--muted-text': isLight ? '#66533D' : '#B9AA8D',
    '--border-color': isLight ? '#B6A58A' : '#5F492E',
    '--subborder-color': isLight ? '#C9BDA3' : '#412D15',
    '--btn-bg': t.primaryColor,
    '--btn-text': buttonText(t.primaryColor, isLight),
    '--btn-hover': isLight ? '#1F150C' : '#F4F0E4',
    '--accent-color': isLight ? '#E1DCC9' : '#A98758',
    '--accent-text': isLight ? '#1F150C' : '#000000',
    '--info-text': isLight ? '#1F150C' : '#F4F0E4',
    '--purple-text': isLight ? '#1F150C' : '#C4AB83',
    '--orange-text': isLight ? '#864821' : '#D9A578',
    '--warning-text': isLight ? '#785018' : '#DFC18A',
    '--success-text': isLight ? '#46533A' : '#B8C69D',
    '--danger-text': isLight ? '#8C3028' : '#EDAB96',
    '--on-solid': '#F4F0E4',
    '--grid-line': isLight ? '#B6A58A' : '#412D15',
    '--timer-display-bg': isLight ? '#D6CEB8' : '#000000',
    '--timer-display-border': isLight ? '#B6A58A' : '#5F492E',
    '--timer-display-shadow': isLight ? '0 3px 8px rgba(31, 21, 12, 0.06)' : '0 4px 20px rgba(0,0,0,0.3)',
    '--timer-digits-shadow': 'none',
    '--timer-orange-bg': isLight ? '#F2E4C9' : '#3F2C1C',
    '--timer-orange-color': isLight ? '#864821' : '#D9A578',
    '--timer-orange-border': isLight ? '#412D15' : '#A98758',
    '--timer-negative-bg': isLight ? '#F4E0D6' : '#41251F',
    '--timer-negative-color': isLight ? '#8C3028' : '#EDAB96',
    '--timer-negative-border': isLight ? '#8C3028' : '#EDAB96',
    '--border-radius': t.borderRadius,
    '--scrollbar-thumb': isLight ? 'rgba(102, 83, 61, 0.35)' : 'rgba(190, 178, 157, 0.3)',
    '--scrollbar-thumb-hover': isLight ? 'rgba(102, 83, 61, 0.6)' : 'rgba(190, 178, 157, 0.6)',
    '--slider-track-bg': isLight ? '#B6A58A' : '#5F492E',
    '--slider-track-hover': isLight ? '#E1DCC9' : '#66533D',
    '--font-family': accessibility?.dyslexiaMode
      ? "'OpenDyslexic', 'Atkinson Hyperlegible', 'Lexend', 'Comic Sans MS', sans-serif"
      : t.fontFamily
  };
};
