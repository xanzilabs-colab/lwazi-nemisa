import type { Recipe } from './types';

export const RECIPES: Recipe[] = [
  {
    id: 'mock',
    match: (u) => u.includes('/mock-funder'),
    steps: [
      { name: 'Personal details', fields: [
        { label: 'Full name', value: 'fullName' }, { label: 'ID number', value: 'idNumber' },
        { label: 'Email', value: 'email' }, { label: 'Phone', value: 'phone' } ] },
      { name: 'Next of kin', fields: [
        { label: 'Parent / guardian name', value: 'parent1Name' }, { label: 'Parent phone', value: 'parent1Phone' },
        { label: 'Next of kin name', value: 'kinName' } ] },
      { name: 'Uploading documents', uploads: [
        { doc: 'id', selector: '#id-doc' }, { doc: 'results', selector: '#results-doc' },
        { doc: 'income', buttonText: 'Upload proof of income' } ] },
      { name: 'Human check' },
      { name: 'One-time PIN' },
      { name: 'Review', final: true },
    ],
  },
];
