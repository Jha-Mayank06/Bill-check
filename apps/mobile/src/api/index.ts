import { createDemoApi } from './demo';
import { createHttpApi } from './http';
import { Api } from './types';

export * from './types';

const url = process.env.EXPO_PUBLIC_API_URL || '';
/** Demo mode when asked for, or when no server address is set yet. */
export const DEMO_MODE = process.env.EXPO_PUBLIC_DEMO === 'true' || !url;

export const api: Api = DEMO_MODE ? createDemoApi() : createHttpApi(url);
