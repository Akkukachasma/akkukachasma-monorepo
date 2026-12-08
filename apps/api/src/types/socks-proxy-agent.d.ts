// Minimal local declaration for socks-proxy-agent v10.
// The package's `exports` map is not resolvable with this project's
// `moduleResolution: node` setting, but the CommonJS runtime require works.
declare module 'socks-proxy-agent' {
  export class SocksProxyAgent {
    constructor(proxy: string, options?: Record<string, unknown>);
  }
}
