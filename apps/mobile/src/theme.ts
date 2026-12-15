import { BillStatus } from './api';

export const colors = {
  bg: '#F5F5F4',
  // Frosted white: almost solid so text stays readable in sunlight, with a hint of the showroom behind.
  card: 'rgba(255,255,255,0.94)',
  text: '#1C1917',
  muted: '#78716C',
  border: '#E7E5E4',
  // From the Anand Marble logo: royal blue badge, red swoosh, grey ribbon.
  primary: '#1F3F9A',
  primaryDark: '#162E73',
  primarySoft: '#E3E9F8',
  accent: '#D7262E',
  ribbon: '#3A3F45',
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
