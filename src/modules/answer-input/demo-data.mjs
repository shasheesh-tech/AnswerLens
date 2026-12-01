/**
 * Sample input used by the "Load demo example" action in Module 1.
 * Marked explicitly as demo input; sources are unverified sample links.
 */
export const DEMO_INPUT_EXAMPLE = Object.freeze({
  label: 'Sample AI answer on heat-pump water heaters (unverified demo input)',
  answerText: [
    'For most single-family homes replacing a standard electric water heater, a heat-pump (hybrid) water heater is generally the lowest-cost option over time.',
    'Because it moves heat from surrounding air instead of generating heat directly, it typically uses two to three times less electricity than a conventional electric tank.',
    'Upfront installation costs are higher, though federal tax credits and utility rebates can lower the purchase price for eligible households.',
    'However, they require enough surrounding air space and may produce noticeable fan noise, so a tankless or standard unit can still make more sense in tight closets or very cold unconditioned spaces.',
  ].join('\n\n'),
  sourceUrls: [
    'https://www.energy.gov/energysaver/heat-pump-water-heaters',
    'https://www.energystar.gov/products/water_heaters/high_efficiency_electric_storage_water_heaters/how_it_works',
    'https://www.consumerreports.org/appliances/water-heaters/buying-guide/',
    'https://www.rheem.com/products/residential/water-heating/heat-pump-water-heaters/',
  ],
});
