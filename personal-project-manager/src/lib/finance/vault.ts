/** The lock on Finances: a master password of its own, apart from the one for Passwords. */
import { createVault } from '@/lib/vault';

export const financeVault = createVault({ scope: 'finance', name: 'Finances', tables: { finance: ['sealed'] } });
