/** Include this file in your editor/tsconfig only. Load the host's bridge.js at runtime. */
export type JSONValue = null | boolean | number | string | readonly JSONValue[] | { readonly [key: string]: JSONValue };
export type Unsubscribe = () => void;
export type Feature =
  | "graphql" | "fetch" | "navigate" | "toast" | "closeDialog"
  | "kv" | "tables" | "theme" | "context" | "lifecycle" | "i18n" | "files";

export interface Capabilities {
  readonly protocolVersion: 1;
  readonly features: Readonly<Partial<Record<Feature, number>>>;
  readonly canWriteKV: boolean;
  readonly limits: Readonly<{ fileBytes: number; kvValueBytes: number; kvTTLSeconds: number; kvPageSize: number }>;
}

export interface ThemeSnapshot {
  readonly theme: "light" | "dark";
  readonly colorScheme: string;
  readonly tokens: Readonly<Record<string, string>>;
}

interface FrameSnapshot extends ThemeSnapshot {
  readonly pluginId: string | null;
  readonly locale: string;
  readonly projectId: number | null;
  readonly page: string | null;
  readonly action: string | null;
  readonly slot: "app.header.actions" | null;
  readonly canWriteKV: boolean;
}

export interface ContextSnapshot extends FrameSnapshot {
  readonly visible: boolean;
}

export interface InitSnapshot extends FrameSnapshot {
  readonly panel: null;
  readonly context: Readonly<Record<string, JSONValue>>;
  readonly config: Readonly<Record<string, JSONValue>>;
  readonly capabilities: Capabilities;
}

export interface BridgeError extends Error {
  name: "AxonhubBridgeError";
  code: "INVALID_ARGUMENT" | "NOT_READY" | "UNSUPPORTED" | "UNAUTHENTICATED" | "FORBIDDEN" | "CONFLICT" |
    "NOT_FOUND" | "RATE_LIMITED" | "TIMEOUT" | "DISPOSED" | "NETWORK_ERROR" | "INVALID_STATE" | "INTERNAL";
  status?: number;
}

export interface KVEntry {
  namespace: string;
  key: string;
  value: string;
  updatedAt: string;
  expiresAt: string | null;
}

export interface KV {
  get(key: string, options?: { namespace?: string }): Promise<string | null>;
  getEntry(key: string, options?: { namespace?: string }): Promise<KVEntry | null>;
  set(key: string, value: string, options?: { namespace?: string; ttlSeconds?: number }): Promise<KVEntry>;
  delete(key: string, options?: { namespace?: string }): Promise<boolean>;
  list(options?: { namespace?: string; prefix?: string; first?: number; after?: string | null }):
    Promise<{ entries: KVEntry[]; nextCursor: string | null }>;
}

type RowID = number | string;
type Stored<Row> = Row & { id: RowID };
type Column<Row> = Extract<keyof Stored<Row>, string>;
type Cell = number | string | boolean | null;

export interface Table<Row extends object> {
  get(id: RowID): Promise<Stored<Row> | null>;
  insert(row: Row): Promise<Stored<Row>>;
  update(id: RowID, patch: Partial<Row>): Promise<Stored<Row> | null>;
  upsert(options: { conflict: Extract<keyof Row, string>[]; row: Row }): Promise<Stored<Row>>;
  delete(id: RowID): Promise<boolean>;
  list(options?: {
    where?: { column: Column<Row>; op: "eq" | "lt" | "lte" | "gt" | "gte"; value: Cell }[];
    orderBy?: { column: Column<Row>; direction: "asc" | "desc" }[];
    first?: number;
    after?: string;
  }): Promise<{ rows: Stored<Row>[]; nextCursor: string | null }>;
}

export interface GraphQLResult<Data> {
  data?: Data | null;
  errors?: { message: string; path?: (string | number)[]; extensions?: Record<string, unknown> }[];
  extensions?: Record<string, unknown>;
}

export interface Bridge {
  ready(): Promise<InitSnapshot>;
  getCapabilities(): Promise<Capabilities>;
  /** Synchronous. Returns false until ready() resolves and after disposal. */
  supports(name: string, minimumVersion?: number): boolean;
  getContext(): Promise<ContextSnapshot>;
  onInit(handler: (snapshot: InitSnapshot) => void): Unsubscribe;
  onTheme(handler: (snapshot: ThemeSnapshot) => void): Unsubscribe;
  onContext(handler: (snapshot: ContextSnapshot) => void): Unsubscribe;
  onDispose(handler: () => void): Unsubscribe;
  readonly i18n: {
    create(messages: Record<string, Record<string, string>>): (key: string, values?: Record<string, string | number>) => string;
    formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
    formatDate(value: Date | number | string, options?: Intl.DateTimeFormatOptions): string;
  };
  /** Use from a click handler after ready(). Resolution means the download was requested. */
  readonly files: {
    saveText(name: `${string}.txt`, text: string): Promise<void>;
    saveJSON(name: `${string}.json`, value: JSONValue): Promise<void>;
  };
  readonly kv: KV;
  readonly tables: {
    open<Row extends object = Record<string, Cell>>(name: string): Table<Row>;
  };
  graphql<Data = Record<string, unknown>>(query: string, variables?: Record<string, JSONValue>, options?: { operationName?: string }):
    Promise<GraphQLResult<Data>>;
  fetch(url: string, init?: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    headers?: Record<string, string>;
    body?: string;
  }): Promise<{ status: number; headers: Record<string, string>; body: string }>;
  navigate(path: string): Promise<void>;
  toast(message: string, options?: { kind?: "info" | "success" | "warning" | "error" }): Promise<void>;
  closeDialog(): Promise<void>;
}

declare global {
  interface Window {
    readonly wivre: Bridge;
    readonly axonhub: Bridge;
  }
}
