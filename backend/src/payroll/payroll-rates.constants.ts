export interface TaxBracket {
  upTo: number | null;
  rate: number;
}

export interface ProvincialRates {
  basicPersonalAmount: number;
  brackets: TaxBracket[];
}

export interface YearlyTaxRates {
  year: number;
  cpp: {
    rate: number;
    maxEarnings: number;
    exemption: number;
    maxContribution: number;
  };
  cpp2: {
    rate: number;
    maxEarnings: number;
    maxContribution: number;
  };
  ei: {
    rate: number;
    maxInsurableEarnings: number;
    maxContribution: number;
  };
  federal: {
    basicPersonalAmount: number;
    brackets: TaxBracket[];
  };
  provincial: {
    [provinceCode: string]: ProvincialRates;
  };
}

// Sources: Canada Revenue Agency (canada.ca) "Current year tax rates and income
// brackets (2026)", CPP/CPP2 contribution rates and maximums, EI premium rates
// and maximums, and provincial finance department publications. Verified August 2026.
// NOTE: Quebec (QC) is intentionally omitted. Quebec has its own provincial tax
// system (administered by Revenu Québec) plus QPP (instead of CPP) and QPIP
// (instead of/alongside EI), which require separate calculation logic entirely.
// Do not guess QC numbers into this table — add a dedicated QC calculation path
// before processing payroll for Quebec employees.
export const TAX_RATES: { [year: number]: YearlyTaxRates } = {
  2026: {
    year: 2026,
    cpp: {
      rate: 0.0595,
      maxEarnings: 74600,
      exemption: 3500,
      maxContribution: 4230.45,
    },
    cpp2: {
      rate: 0.04,
      maxEarnings: 85000,
      maxContribution: 416.0,
    },
    ei: {
      rate: 0.0163,
      maxInsurableEarnings: 68900,
      maxContribution: 1123.07,
    },
    federal: {
      basicPersonalAmount: 16452,
      brackets: [
        { upTo: 58523, rate: 0.14 },
        { upTo: 117045, rate: 0.205 },
        { upTo: 181440, rate: 0.26 },
        { upTo: 258482, rate: 0.29 },
        { upTo: null, rate: 0.33 },
      ],
    },
    provincial: {
      AB: {
        basicPersonalAmount: 22769,
        brackets: [
          { upTo: 61200, rate: 0.08 },
          { upTo: 154259, rate: 0.1 },
          { upTo: 185111, rate: 0.12 },
          { upTo: 246813, rate: 0.13 },
          { upTo: 370220, rate: 0.14 },
          { upTo: null, rate: 0.15 },
        ],
      },
      BC: {
        basicPersonalAmount: 13216,
        brackets: [
          { upTo: 50363, rate: 0.056 },
          { upTo: 100728, rate: 0.077 },
          { upTo: 115648, rate: 0.105 },
          { upTo: 140430, rate: 0.1229 },
          { upTo: 190405, rate: 0.147 },
          { upTo: 265545, rate: 0.168 },
          { upTo: null, rate: 0.205 },
        ],
      },
      MB: {
        basicPersonalAmount: 15780,
        brackets: [
          { upTo: 47564, rate: 0.108 },
          { upTo: 101200, rate: 0.1275 },
          { upTo: null, rate: 0.174 },
        ],
      },
      NB: {
        basicPersonalAmount: 13664,
        brackets: [
          { upTo: 52333, rate: 0.094 },
          { upTo: 104666, rate: 0.14 },
          { upTo: 193861, rate: 0.16 },
          { upTo: null, rate: 0.195 },
        ],
      },
      NL: {
        basicPersonalAmount: 13094,
        brackets: [
          { upTo: 44678, rate: 0.087 },
          { upTo: 89354, rate: 0.145 },
          { upTo: 159528, rate: 0.158 },
          { upTo: 223340, rate: 0.178 },
          { upTo: 285319, rate: 0.198 },
          { upTo: 570638, rate: 0.208 },
          { upTo: 1141275, rate: 0.213 },
          { upTo: null, rate: 0.218 },
        ],
      },
      NS: {
        basicPersonalAmount: 11932,
        brackets: [
          { upTo: 30995, rate: 0.0879 },
          { upTo: 61991, rate: 0.1495 },
          { upTo: 97417, rate: 0.1667 },
          { upTo: 157124, rate: 0.175 },
          { upTo: null, rate: 0.21 },
        ],
      },
      NT: {
        basicPersonalAmount: 18198,
        brackets: [
          { upTo: 53003, rate: 0.059 },
          { upTo: 106009, rate: 0.086 },
          { upTo: 172346, rate: 0.122 },
          { upTo: null, rate: 0.1405 },
        ],
      },
      NU: {
        basicPersonalAmount: 19659,
        brackets: [
          { upTo: 55801, rate: 0.04 },
          { upTo: 111602, rate: 0.07 },
          { upTo: 181439, rate: 0.09 },
          { upTo: null, rate: 0.115 },
        ],
      },
      ON: {
        basicPersonalAmount: 12989,
        brackets: [
          { upTo: 53891, rate: 0.0505 },
          { upTo: 107785, rate: 0.0915 },
          { upTo: 150000, rate: 0.1116 },
          { upTo: 220000, rate: 0.1216 },
          { upTo: null, rate: 0.1316 },
        ],
      },
      PE: {
        basicPersonalAmount: 15000,
        brackets: [
          { upTo: 33928, rate: 0.095 },
          { upTo: 65820, rate: 0.1347 },
          { upTo: 106890, rate: 0.166 },
          { upTo: 142520, rate: 0.1762 },
          { upTo: 200000, rate: 0.19 },
          { upTo: null, rate: 0.2 },
        ],
      },
      SK: {
        basicPersonalAmount: 20381,
        brackets: [
          { upTo: 54532, rate: 0.105 },
          { upTo: 155805, rate: 0.125 },
          { upTo: null, rate: 0.145 },
        ],
      },
      YT: {
        basicPersonalAmount: 16452,
        brackets: [
          { upTo: 58523, rate: 0.064 },
          { upTo: 117045, rate: 0.09 },
          { upTo: 181440, rate: 0.109 },
          { upTo: 500000, rate: 0.128 },
          { upTo: null, rate: 0.15 },
        ],
      },
    },
  },
};

export function getTaxRatesForYear(year: number): YearlyTaxRates {
  const rates = TAX_RATES[year];
  if (!rates) {
    throw new Error(
      `No tax rates configured for year ${year}. Add TAX_RATES[${year}] to payroll-rates.constants.ts before processing pay runs in this year.`,
    );
  }
  return rates;
}

export function getProvincialRates(year: number, province: string): ProvincialRates {
  const yearRates = getTaxRatesForYear(year);
  const provRates = yearRates.provincial[province];
  if (!provRates) {
    throw new Error(
      `No provincial tax rates configured for ${province} in ${year}. Add it to payroll-rates.constants.ts.`,
    );
  }
  return provRates;
}
