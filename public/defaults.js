// Starting lists. Everything here is editable inside the app (stored in your
// browser); edit this file to change what a fresh install starts with.
// NSE symbols end in .NS (use .BO for BSE). Unlisted companies (NSE, Jio
// Platforms, Money View) are left out until they list; #27 was missing from the
// source image.

window.DEFAULT_LISTS = {
  longTerm: {
    title: 'Long-term list (ATF Top 60, 8 Nov 2026 – 1 Oct 2028)',
    symbols: [
      'CIPLA.NS', 'MANAPPURAM.NS', 'M&MFIN.NS', 'JIOFIN.NS', 'NSDL.NS', 'CDSL.NS', 'CAMS.NS',
      'RBLBANK.NS', 'HYUNDAI.NS', 'GRSE.NS', 'HAL.NS', 'BEL.NS', 'BDL.NS', 'MAZDOCK.NS',
      'PARAS.NS', 'MTARTECH.NS', 'ZENTEC.NS', 'APOLLO.NS', 'PTCIL.NS', 'BHARATFORG.NS',
      'NEULANDLAB.NS', 'POLYCAB.NS', 'ULTRACEMCO.NS', 'FORCEMOT.NS', 'SUNPHARMA.NS', 'M&M.NS',
      'MUTHOOTFIN.NS', 'TMPV.NS', 'VBL.NS', 'SOLARINDS.NS', 'GROWW.NS', 'IREDA.NS', 'IEX.NS',
      'IRFC.NS', 'RVNL.NS', 'IRCON.NS', 'BAJAJHFL.NS', 'NMDC.NS', 'SBIN.NS', 'IDBI.NS',
      'MAHABANK.NS', 'CENTRALBK.NS', 'IOB.NS', 'PNB.NS', 'BANKBARODA.NS', 'CANBK.NS',
      'HDFCBANK.NS', 'ICICIBANK.NS', 'AXISBANK.NS', 'KOTAKBANK.NS', 'KALYANKJIL.NS',
      'CUPID.NS', 'COCHINSHIP.NS', 'BMW.NS', 'PINELABS.NS', 'INDUSINDBK.NS',
    ],
  },
  // Your own swing ideas with buy and sell levels (from ATF, valid 8 Nov 2026 – 20 Jan 2027).
  swingIdeas: [
    { symbol: 'PCJEWELLER.NS', buy: [15], sell: [18], until: '2027-01-20', note: 'ATF swing list' },
    { symbol: 'YESBANK.NS', buy: [15, 17], sell: [20.5, 23.5], until: '2027-01-20', note: 'ATF swing list' },
    { symbol: 'IDEA.NS', buy: [12.5], sell: [16], until: '2027-01-20', note: 'ATF swing list' },
    { symbol: 'OLAELEC.NS', buy: [29], sell: [42.5, 47], until: '2027-01-20', note: 'ATF swing list' },
  ],
  funds: [
    'Aditya Birla Sun Life Defence Fund Direct Growth',
    'Motilal Oswal Nifty India Defence Index Fund Direct Growth',
    'Nippon India Large Cap Fund Direct Growth',
    'Quant Small Cap Fund Direct Growth',
    'Groww Nifty India Defence ETF FoF Direct Growth',
    'Nippon India Small Cap Fund Direct Growth',
  ],
  portfolio: [],
};
