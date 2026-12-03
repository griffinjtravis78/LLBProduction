import { address } from '../options.js';

export default {
  number: 2.0, // BL-08: Module 2.1 is saved as module_number 2.0 (locked).
  code: '2.1',
  title: 'Physical Asset Register',
  summary: 'Real estate, vehicles, valuables, and jurisdictional location addresses',
  intro: 'Catalog real estate properties, vehicles, collectibles, and valuable physical assets along with their jurisdictional locations.',
  minTier: 1,
  sections: [
    { kind: 'repeat', key: 'physical_assets', title: 'Physical Assets & Real Estate', itemLabel: 'Asset', addLabel: '+ Add Asset',
      maxRows: { 1: 5 },
      fields: [
        { key: 'desc', label: 'Asset Description', type: 'text', width: 'half', placeholder: 'e.g., Primary Residence, 2024 Buick Encore' },
        { key: 'category', label: 'Asset Category', type: 'select', width: 'half', options: ['Real Estate', 'Vehicle', 'Valuable Collectible / Jewelry', 'Other Tangible Asset'] },
        { key: 'value', label: 'Estimated Value ($)', type: 'number', width: 'half', placeholder: '0.00', min: 0, step: '0.01' },
        { key: 'custodian', label: 'Custodian / Storage Location', type: 'text', width: 'half', placeholder: 'e.g., Home Safe, Bank Vault' },
        ...address('', { streetLabel: 'Jurisdictional Street Address' }),
      ]},
  ],
};
