import { ConfigService } from '@nestjs/config';

const DEFAULT_VERSION = 'v25.0';
const VERSION = /^v\d+\.\d+$/;

function read(config: Pick<ConfigService, 'get'>, key: string) {
  const value = config.get<string>(key)?.trim();
  return value && VERSION.test(value) ? value : undefined;
}

/**
 * Version of the Graph API the BACKEND calls (META_GRAPH_API_VERSION). Single source for every server-side call, so it
 * can be raised on its own (e.g. to v27.0 in staging first) without touching anything else.
 */
export function graphApiVersion(config: Pick<ConfigService, 'get'>) {
  return read(config, 'META_GRAPH_API_VERSION') ?? DEFAULT_VERSION;
}

/**
 * Version of the Facebook JavaScript SDK the BROWSER loads (META_JS_SDK_VERSION). Deliberately independent from the
 * Graph version: the SDK and the server are upgraded and tested separately.
 */
export function jsSdkVersion(config: Pick<ConfigService, 'get'>) {
  return read(config, 'META_JS_SDK_VERSION') ?? DEFAULT_VERSION;
}

export const graphRoot = (config: Pick<ConfigService, 'get'>) => `https://graph.facebook.com/${graphApiVersion(config)}`;
