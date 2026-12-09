// Stock universes scanned for each market. Edit these lists to change what the
// app tracks for "Top Stocks", "Recommended" and "Swing Trades".

const MARKETS = {
  US: {
    name: 'United States',
    index: '^GSPC',
    indexName: 'S&P 500',
    currency: 'USD',
    symbols: [
      'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO', 'JPM', 'V',
      'MA', 'UNH', 'XOM', 'LLY', 'JNJ', 'PG', 'HD', 'COST', 'WMT', 'NFLX',
      'AMD', 'CRM', 'ORCL', 'ADBE', 'KO', 'PEP', 'MRK', 'ABBV', 'BAC', 'CVX',
      'INTC', 'QCOM', 'TXN', 'CAT', 'GE', 'BA', 'DIS', 'NKE', 'MCD', 'PLTR',
    ],
  },
  IN: {
    name: 'India (NSE)',
    index: '^NSEI',
    indexName: 'NIFTY 50',
    currency: 'INR',
    symbols: [
      'RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'ICICIBANK.NS', 'INFY.NS', 'BHARTIARTL.NS',
      'ITC.NS', 'SBIN.NS', 'LT.NS', 'HINDUNILVR.NS', 'BAJFINANCE.NS', 'KOTAKBANK.NS',
      'AXISBANK.NS', 'MARUTI.NS', 'SUNPHARMA.NS', 'HCLTECH.NS', 'TITAN.NS', 'ULTRACEMCO.NS',
      'ASIANPAINT.NS', 'NTPC.NS', 'POWERGRID.NS', 'ONGC.NS', 'M&M.NS', 'WIPRO.NS',
      'NESTLEIND.NS', 'JSWSTEEL.NS', 'TATASTEEL.NS', 'ADANIENT.NS', 'ADANIPORTS.NS',
      'COALINDIA.NS', 'BAJAJFINSV.NS', 'TECHM.NS', 'HINDALCO.NS', 'GRASIM.NS', 'CIPLA.NS',
      'DRREDDY.NS', 'BRITANNIA.NS', 'EICHERMOT.NS', 'HEROMOTOCO.NS', 'APOLLOHOSP.NS',
      'SBILIFE.NS', 'HDFCLIFE.NS', 'BPCL.NS', 'INDUSINDBK.NS', 'TRENT.NS', 'BEL.NS',
    ],
    // Extra small & mid caps scanned for Breakout Watch (edit freely)
    smallMid: [
      'CUPID.NS', 'KPITTECH.NS', 'DIXON.NS', 'PERSISTENT.NS', 'CGPOWER.NS', 'BSE.NS', 'ANANDRATHI.NS',
      'KAYNES.NS', 'DATAPATTNS.NS', 'GRAVITA.NS', 'POLYMED.NS', 'SANSERA.NS', 'FLUOROCHEM.NS',
      'KRISHNADEF.NS', 'AFFLE.NS', 'NEWGEN.NS', 'TIMKEN.NS', 'ELECON.NS', 'TITAGARH.NS', 'JYOTICNC.NS',
      'WAAREEENER.NS', 'PGEL.NS', 'AMBER.NS', 'ASTRAL.NS', 'SUPREMEIND.NS', 'POLICYBZR.NS', 'COFORGE.NS',
      'MCX.NS', 'ANGELONE.NS', 'GODFRYPHLP.NS', 'NAVINFLUOR.NS', 'LAURUSLABS.NS', 'GLENMARK.NS',
    ],
  },
};

module.exports = { MARKETS };
