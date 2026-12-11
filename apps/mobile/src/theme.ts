import { BillStatus } from './api';

export const colors = {
  bg: '#F5F5F4',
  card: '#FFFFFF',
  text: '#1C1917',
  muted: '#78716C',
  border: '#E7E5E4',
  primary: '#0F766E',
  primaryDark: '#115E59',
  primarySoft: '#CCFBF1',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  warn: '#B45309',
  warnSoft: '#FEF3C7',
  ok: '#15803D',
  okSoft: '#DCFCE7',
};

export const statusColors: Record<BillStatus, { fg: string; bg: string }> = {
  CREATED: { fg: '#1D4ED8', bg: '#DBEAFE' },
  ASSIGNED: { fg: '#7C3AED', bg: '#EDE9FE' },
  LOADED: { fg: '#B45309', bg: '#FEF3C7' },
  LEFT: { fg: '#C2410C', bg: '#FFEDD5' },
  DELIVERED: { fg: '#15803D', bg: '#DCFCE7' },
  CANCELLED: { fg: '#57534E', bg: '#E7E5E4' },
};

export const space = (n: number) => n * 4;
