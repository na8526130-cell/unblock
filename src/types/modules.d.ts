declare module '@mercuryworkshop/wisp-js/server' {
  export interface WispServerOptions {
    hostname_blacklist: string[] | null;
    hostname_whitelist: string[] | null;
    port_blacklist: number[] | null;
    port_whitelist: number[] | null;
    allow_direct_ip: boolean;
    allow_private_ips: boolean;
    allow_loopback_ips: boolean;
    stream_limit_per_host: number;
    stream_limit_total: number;
    allow_udp_streams: boolean;
    allow_tcp_streams: boolean;
    dns_ttl: number;
    dns_cache_size: number;
    dns_method: string;
    dns_servers: string[] | null;
    dns_result_order: string;
    parse_real_ip: boolean;
    parse_real_ip_from: string[];
    send_buffer_size: number;
    wisp_version: number;
    wisp_motd: string | null;
  }

  export const server: {
    options: WispServerOptions;
    routeRequest: (
      request: import('node:http').IncomingMessage,
      socket: import('node:stream').Duplex,
      head: Buffer,
      connOptions?: Record<string, unknown>,
    ) => void;
    parse_real_ip: (
      headers: import('node:http').IncomingHttpHeaders,
      clientIp?: string,
    ) => string | undefined;
  };
}
