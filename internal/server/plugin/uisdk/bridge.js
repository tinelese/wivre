(function () {
  "use strict";

  var PROTOCOL = "axonhub.plugin-ui";
  var VERSION = 1;
  var READY_TIMEOUT_MS = 10000;
  var CALL_TIMEOUT_MS = 15000;
  var FILE_MAX_BYTES = 5 * 1024 * 1024;
  var KV_MAX_BYTES = 256 * 1024;
  var KV_MAX_TTL = 90 * 24 * 60 * 60;
  var KV_MAX_PAGE = 100;
  var BASE_METHODS = { graphql: 1, fetch: 1, navigate: 1, toast: 1 };
  var MESSAGES = {
    INVALID_ARGUMENT: "Invalid argument",
    NOT_READY: "Not ready",
    UNSUPPORTED: "Unsupported feature",
    UNAUTHENTICATED: "Unauthenticated",
    FORBIDDEN: "Forbidden",
    CONFLICT: "Conflict",
    NOT_FOUND: "Not found",
    RATE_LIMITED: "Rate limited",
    TIMEOUT: "Timed out",
    DISPOSED: "Disposed",
    NETWORK_ERROR: "Network error",
    INVALID_STATE: "Invalid state",
    INTERNAL: "Internal error"
  };

  var parentOrigin = null;
  var sessionId = null;
  var initPayload = null;
  var currentTheme = null;
  var readyPromise = null;
  var readyResolve = null;
  var readyReject = null;
  var readyTimer = null;
  var readySettled = false;
  var helloSent = false;
  var disposed = false;
  var callSeq = 0;
  var pending = new Map();
  var initListeners = new Map();
  var themeListeners = new Map();
  var contextListeners = new Map();
  var disposeListeners = new Map();
  var currentContext = null;
  var downloads = new Map();
  // Keep this list identical to PLUGIN_UI_TOKEN_NAMES in frontend/src/features/plugins/plugin-ui.ts.
  var TOKEN_NAMES = [
    "--background",
    "--foreground",
    "--card",
    "--card-foreground",
    "--popover",
    "--popover-foreground",
    "--primary",
    "--primary-foreground",
    "--secondary",
    "--secondary-foreground",
    "--muted",
    "--muted-foreground",
    "--accent",
    "--accent-foreground",
    "--destructive",
    "--destructive-foreground",
    "--border",
    "--input",
    "--ring",
    "--radius",
    "--font-sans",
    "--font-mono",
    "--shadow-2xs",
    "--shadow-xs",
    "--shadow-sm",
    "--shadow",
    "--shadow-md",
    "--shadow-lg",
    "--shadow-xl",
    "--shadow-2xl"
  ];
  var TOKEN_VALUE_MAX = 200;

  function bridgeError(code, status) {
    var mapped = Object.prototype.hasOwnProperty.call(MESSAGES, code) ? code : "INTERNAL";
    var error = new Error(MESSAGES[mapped]);
    error.name = "AxonhubBridgeError";
    error.code = mapped;
    if (typeof status === "number") {
      error.status = status;
    }
    return error;
  }

  function errorFromHost(error) {
    var status = error && typeof error.status === "number" ? error.status : undefined;
    var code = error && typeof error.code === "string" ? error.code : "";
    var mapped = "INTERNAL";
    if (status === 401) {
      mapped = "UNAUTHENTICATED";
    } else if (status === 403) {
      mapped = "FORBIDDEN";
    } else if (status === 404) {
      mapped = "NOT_FOUND";
    } else if (status === 429) {
      mapped = "RATE_LIMITED";
    } else if (code === "TIMEOUT" || code === "NETWORK_ERROR" || code === "INVALID_STATE") {
      mapped = code;
    } else if (typeof status === "number") {
      mapped = "INTERNAL";
    } else if (Object.prototype.hasOwnProperty.call(MESSAGES, code)) {
      mapped = code;
    }
    return bridgeError(mapped, status);
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }
    var proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      return true;
    }
    // A structured clone from the parent window is an ordinary object whose
    // prototype belongs to that realm, so it is not this realm's Object.prototype.
    return proto !== null && Object.getPrototypeOf(proto) === null;
  }

  function isJSONValue(value, ancestors) {
    if (value === null) {
      return true;
    }
    var kind = typeof value;
    if (kind === "string" || kind === "boolean") {
      return true;
    }
    if (kind === "number") {
      return Number.isFinite(value);
    }
    var array = Array.isArray(value);
    if (!array && !isPlainObject(value)) return false;
    if (!ancestors) ancestors = new Set();
    if (ancestors.has(value)) return false;
    ancestors.add(value);
    var keys = array ? null : Object.keys(value);
    var count = array ? value.length : keys.length;
    for (var i = 0; i < count; i++) {
      if (!isJSONValue(value[array ? i : keys[i]], ancestors)) return false;
    }
    ancestors.delete(value);
    return true;
  }

  function cloneJSON(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function freezeDeep(value) {
    if (!value || typeof value !== "object") {
      return value;
    }
    Object.freeze(value);
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) {
        freezeDeep(value[i]);
      }
      return value;
    }
    var keys = Object.keys(value);
    for (var j = 0; j < keys.length; j++) {
      freezeDeep(value[keys[j]]);
    }
    return value;
  }

  function isTokenValue(value) {
    if (typeof value !== "string" || value.length === 0 || value.length > TOKEN_VALUE_MAX) {
      return false;
    }
    for (var i = 0; i < value.length; i++) {
      var code = value.charCodeAt(i);
      if (code <= 31 || code === 127) {
        return false;
      }
    }
    return value.indexOf(";") === -1 && value.indexOf("{") === -1 && value.indexOf("}") === -1 &&
      value.indexOf("<") === -1 && value.indexOf(">") === -1 && value.indexOf("\\") === -1;
  }

  function sanitizeTokens(raw) {
    var tokens = {};
    if (!isPlainObject(raw)) {
      return tokens;
    }
    for (var i = 0; i < TOKEN_NAMES.length; i++) {
      var name = TOKEN_NAMES[i];
      if (isTokenValue(raw[name])) {
        tokens[name] = raw[name];
      }
    }
    return tokens;
  }

  function sameTokens(left, right) {
    for (var i = 0; i < TOKEN_NAMES.length; i++) {
      var name = TOKEN_NAMES[i];
      var a = left && Object.prototype.hasOwnProperty.call(left, name) ? left[name] : undefined;
      var b = right && Object.prototype.hasOwnProperty.call(right, name) ? right[name] : undefined;
      if (a !== b) {
        return false;
      }
    }
    return true;
  }

  function applyThemeStyle() {
    var root = typeof document !== "undefined" ? document.documentElement : null;
    if (!root || !root.style || typeof root.style.setProperty !== "function") {
      return;
    }
    var tokens = currentTheme && currentTheme.tokens ? currentTheme.tokens : {};
    for (var i = 0; i < TOKEN_NAMES.length; i++) {
      var name = TOKEN_NAMES[i];
      if (Object.prototype.hasOwnProperty.call(tokens, name)) {
        root.style.setProperty(name, tokens[name]);
      } else if (typeof root.style.removeProperty === "function") {
        root.style.removeProperty(name);
      }
    }
    var scheme = currentTheme && currentTheme.theme === "dark" ? "dark" : "light";
    root.style.setProperty("color-scheme", scheme);
  }

  function themeSnapshot() {
    return freezeDeep({
      theme: currentTheme.theme,
      colorScheme: currentTheme.colorScheme,
      tokens: cloneJSON(currentTheme.tokens || {})
    });
  }

  // The original v1 host predates feature advertisements. Its four methods
  // are the only remote calls we can assume when the field is absent.
  function negotiate(payload) {
    var offered = payload.features === undefined ? BASE_METHODS : payload.features;
    var features = { context: 1, lifecycle: 1, theme: 1, i18n: 1 };
    function accepts(method) {
      return isPlainObject(offered) && Object.prototype.hasOwnProperty.call(offered, method) &&
        Number.isSafeInteger(offered[method]) && offered[method] >= 1;
    }
    Object.keys(BASE_METHODS).forEach(function (method) {
      if (accepts(method)) features[method] = 1;
    });
    if (features.graphql) {
      features.kv = 1;
      features.tables = 1;
    }
    if (payload.action && !payload.page && payload.slot === "app.header.actions" && accepts("closeDialog")) {
      features.closeDialog = 1;
    }
    if (typeof document !== "undefined" && typeof document.createElement === "function" &&
      typeof Blob === "function" && typeof URL.createObjectURL === "function" &&
      typeof URL.revokeObjectURL === "function" && window.navigator && window.navigator.userActivation &&
      typeof window.navigator.userActivation.isActive === "boolean") {
      features.files = 1;
    }
    return {
      protocolVersion: VERSION,
      features: features,
      canWriteKV: payload.canWriteKV === true,
      limits: { fileBytes: FILE_MAX_BYTES, kvValueBytes: KV_MAX_BYTES, kvTTLSeconds: KV_MAX_TTL, kvPageSize: KV_MAX_PAGE }
    };
  }

  function supports(name, minimum) {
    if (minimum === undefined) minimum = 1;
    if (disposed || !initPayload || typeof name !== "string" || !Number.isSafeInteger(minimum) || minimum < 1) {
      return false;
    }
    var features = initPayload.capabilities.features;
    return Object.prototype.hasOwnProperty.call(features, name) && features[name] >= minimum;
  }

  function requireSession() {
    if (disposed) throw bridgeError("DISPOSED");
    if (!initPayload) throw bridgeError("NOT_READY");
  }

  async function getCapabilities() {
    await ready();
    requireSession();
    return initPayload.capabilities;
  }

  async function getContext() {
    await ready();
    requireSession();
    return currentContext;
  }

  function refreshContext() {
    if (disposed || !initPayload) return;
    var visible = typeof document === "undefined" || !document.hidden;
    if (currentContext && currentContext.visible === visible && currentContext.tokens === currentTheme.tokens) return;
    currentContext = freezeDeep({
      pluginId: initPayload.pluginId,
      page: initPayload.page,
      action: initPayload.action,
      slot: initPayload.slot,
      projectId: initPayload.projectId,
      locale: initPayload.locale,
      theme: currentTheme.theme,
      colorScheme: currentTheme.colorScheme,
      tokens: currentTheme.tokens,
      visible: visible,
      canWriteKV: initPayload.capabilities.canWriteKV
    });
    notify(contextListeners, currentContext);
  }

  function ensureOrigin() {
    if (parentOrigin) {
      return parentOrigin;
    }
    var href = window.location && window.location.href;
    if (typeof href !== "string" || href === "") {
      return null;
    }
    var url;
    try {
      url = new URL(href);
    } catch (err) {
      return null;
    }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.origin || url.origin === "null") {
      return null;
    }
    parentOrigin = url.origin;
    return parentOrigin;
  }

  function post(message) {
    if (!parentOrigin || !window.parent || typeof window.parent.postMessage !== "function") {
      return false;
    }
    try {
      window.parent.postMessage(message, parentOrigin);
    } catch (err) {
      return false;
    }
    return true;
  }

  function reportPageError(message) {
    if (disposed || !sessionId || !parentOrigin) {
      return;
    }
    var text = typeof message === "string" && message ? message : "Error";
    post({
      protocol: PROTOCOL,
      version: VERSION,
      type: "pageError",
      sessionId: sessionId,
      payload: { message: text }
    });
  }

  function safeCall(handler, snapshot) {
    try {
      handler(snapshot);
    } catch (err) {
      reportPageError(err && typeof err.message === "string" && err.message ? err.message : "Error");
    }
  }

  function clearReadyTimer() {
    if (readyTimer != null) {
      window.clearTimeout(readyTimer);
      readyTimer = null;
    }
  }

  function failReady(error) {
    if (readySettled) {
      return;
    }
    readySettled = true;
    clearReadyTimer();
    if (readyReject) {
      readyReject(error);
    }
  }

  function notify(listeners, snapshot) {
    var handlers = Array.from(listeners.keys());
    for (var i = 0; i < handlers.length; i++) {
      if (!listeners.has(handlers[i])) continue;
      listeners.set(handlers[i], true);
      safeCall(handlers[i], snapshot);
    }
  }

  function acceptInit(data) {
    if (readySettled || disposed) {
      return;
    }
    if (typeof data.sessionId !== "string" || data.sessionId === "") {
      return;
    }
    if (!isPlainObject(data.payload)) {
      return;
    }
    sessionId = data.sessionId;
    var payload = cloneJSON(data.payload);
    payload.tokens = sanitizeTokens(payload.tokens);
    payload.capabilities = negotiate(payload);
    delete payload.features;
    payload.pluginId = typeof payload.pluginId === "string" ? payload.pluginId : null;
    payload.canWriteKV = payload.capabilities.canWriteKV;
    payload.page = payload.page || null;
    payload.action = payload.action || null;
    payload.slot = payload.slot || null;
    payload.panel = payload.panel || null;
    payload.context = payload.context || {};
    initPayload = freezeDeep(payload);
    currentTheme = {
      theme: initPayload.theme,
      colorScheme: initPayload.colorScheme,
      tokens: initPayload.tokens
    };
    applyThemeStyle();
    if (typeof document !== "undefined" && document.documentElement && !document.documentElement.lang) {
      document.documentElement.lang = initPayload.locale;
    }
    readySettled = true;
    clearReadyTimer();
    if (readyResolve) {
      readyResolve(initPayload);
    }
    refreshContext();
    notify(initListeners, initPayload);
    notify(themeListeners, themeSnapshot());
  }

  function acceptReply(data) {
    if (!sessionId || data.sessionId !== sessionId) {
      return;
    }
    if (typeof data.id !== "string" && typeof data.id !== "number") {
      return;
    }
    var item = pending.get(String(data.id));
    if (!item) {
      return;
    }
    pending.delete(String(data.id));
    window.clearTimeout(item.timer);
    if (data.ok === true) {
      item.resolve(data.result == null ? undefined : data.result);
      return;
    }
    item.reject(errorFromHost(data.error));
  }

  function acceptTheme(data) {
    if (disposed || !sessionId || data.sessionId !== sessionId || !isPlainObject(data.payload)) {
      return;
    }
    var tokens = sanitizeTokens(data.payload.tokens);
    if (
      currentTheme &&
      currentTheme.theme === data.payload.theme &&
      currentTheme.colorScheme === data.payload.colorScheme &&
      sameTokens(currentTheme.tokens, tokens)
    ) {
      return;
    }
    currentTheme = {
      theme: data.payload.theme,
      colorScheme: data.payload.colorScheme,
      tokens: tokens
    };
    applyThemeStyle();
    refreshContext();
    notify(themeListeners, themeSnapshot());
  }

  function onMessage(event) {
    if (disposed || !event || event.source !== window.parent) {
      return;
    }
    if (!parentOrigin || event.origin !== parentOrigin) {
      return;
    }
    var data = event.data;
    if (!data || typeof data !== "object") {
      return;
    }
    if (data.protocol !== PROTOCOL || data.version !== VERSION) {
      return;
    }
    if (data.type === "init") {
      acceptInit(data);
    } else if (data.type === "reply") {
      acceptReply(data);
    } else if (data.type === "theme") {
      acceptTheme(data);
    }
  }

  function onError(event) {
    reportPageError(event && typeof event.message === "string" ? event.message : "Error");
  }

  function onRejection(event) {
    var reason = event && event.reason;
    var message = "Unhandled rejection";
    if (typeof reason === "string") {
      message = reason;
    } else if (reason && typeof reason.message === "string" && reason.message) {
      message = reason.message;
    }
    reportPageError(message);
  }

  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;
    window.removeEventListener("pagehide", dispose);
    window.removeEventListener("message", onMessage);
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    if (typeof document !== "undefined" && document.removeEventListener) {
      document.removeEventListener("visibilitychange", refreshContext);
    }
    clearReadyTimer();
    if (!readySettled && readyReject) {
      readySettled = true;
      readyReject(bridgeError("DISPOSED"));
    }
    pending.forEach(function (item) {
      window.clearTimeout(item.timer);
      item.reject(bridgeError("DISPOSED"));
    });
    pending.clear();
    downloads.forEach(function (timer, url) {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
    });
    downloads.clear();
    initListeners.clear();
    themeListeners.clear();
    contextListeners.clear();
    notify(disposeListeners);
    disposeListeners.clear();
  }

  function ready() {
    if (readyPromise) {
      return readyPromise;
    }
    if (disposed) {
      readySettled = true;
      readyPromise = Promise.reject(bridgeError("DISPOSED"));
      return readyPromise;
    }
    if (!ensureOrigin()) {
      readySettled = true;
      readyPromise = Promise.reject(bridgeError("INTERNAL"));
      return readyPromise;
    }
    readyPromise = new Promise(function (resolve, reject) {
      readyResolve = resolve;
      readyReject = reject;
    });
    readyTimer = window.setTimeout(function () {
      failReady(bridgeError("TIMEOUT"));
    }, READY_TIMEOUT_MS);
    if (!helloSent) {
      helloSent = true;
      post({
        protocol: PROTOCOL,
        version: VERSION,
        type: "hello"
      });
    }
    return readyPromise;
  }

  function subscribe(listeners, handler, snapshot) {
    if (disposed || typeof handler !== "function") {
      return function () {};
    }
    // A subscription created by another listener can receive an update before
    // its initial microtask. Record delivery to avoid emitting it twice.
    if (!listeners.has(handler)) listeners.set(handler, false);
    if (initPayload && snapshot) {
      window.queueMicrotask(function () {
        if (disposed || listeners.get(handler) !== false) return;
        listeners.set(handler, true);
        safeCall(handler, snapshot());
      });
    }
    return function unsubscribe() {
      listeners.delete(handler);
    };
  }

  function onInit(handler) {
    return subscribe(initListeners, handler, function () { return initPayload; });
  }

  function onTheme(handler) {
    return subscribe(themeListeners, handler, themeSnapshot);
  }

  function onContext(handler) {
    return subscribe(contextListeners, handler, function () { return currentContext; });
  }

  function onDispose(handler) {
    return subscribe(disposeListeners, handler);
  }

  function declaredOperations(query) {
    // Strings and comments are tokens so braces/keywords inside them are ignored.
    var tokens = String(query).match(/#[^\n]*|"""(?:\\[\s\S]|[^\\])*?"""|"(?:\\.|[^"\\])*"|[A-Za-z_][A-Za-z0-9_]*|[{}()]/g) || [];
    var count = 0;
    var braces = 0;
    var parens = 0;
    var definitionStart = true;
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (token[0] === '"' || token[0] === '#') continue;
      if (definitionStart) {
        if (token === "query" || token === "mutation" || token === "subscription" || token === "{") count++;
        definitionStart = false;
      }
      if (token === "(") parens++;
      if (token === ")") parens--;
      if (token === "{") braces++;
      if (token === "}") {
        braces--;
        if (braces === 0 && parens === 0) definitionStart = true;
      }
    }
    return count;
  }

  function sendCall(method, params) {
    if (!supports(method)) return Promise.reject(bridgeError("UNSUPPORTED"));
    callSeq += 1;
    var id = "c" + callSeq;
    return new Promise(function (resolve, reject) {
      var timer = window.setTimeout(function () {
        if (!pending.has(id)) {
          return;
        }
        pending.delete(id);
        reject(bridgeError("TIMEOUT"));
      }, CALL_TIMEOUT_MS);
      pending.set(id, { resolve: resolve, reject: reject, timer: timer });
      post({
        protocol: PROTOCOL,
        version: VERSION,
        type: "call",
        sessionId: sessionId,
        id: id,
        method: method,
        params: params
      });
    });
  }

  function call(method, params) {
    if (disposed) {
      return Promise.reject(bridgeError("DISPOSED"));
    }
    if (readySettled && sessionId) {
      return sendCall(method, params);
    }
    return ready().then(function () {
      if (disposed) {
        return Promise.reject(bridgeError("DISPOSED"));
      }
      if (!sessionId) {
        return Promise.reject(bridgeError("NOT_READY"));
      }
      return sendCall(method, params);
    });
  }

  function graphql(query, variables, options) {
    if (typeof query !== "string" || query.trim() === "") {
      return Promise.reject(bridgeError("INVALID_ARGUMENT"));
    }
    var vars = variables === undefined ? {} : variables;
    if (!isPlainObject(vars) || !isJSONValue(vars)) {
      return Promise.reject(bridgeError("INVALID_ARGUMENT"));
    }
    var params = { query: query, variables: vars };
    var operationName = "";
    if (options !== undefined && options !== null) {
      if (!isPlainObject(options)) {
        return Promise.reject(bridgeError("INVALID_ARGUMENT"));
      }
      if (options.operationName !== undefined) {
        if (typeof options.operationName !== "string" || options.operationName.trim() === "") {
          return Promise.reject(bridgeError("INVALID_ARGUMENT"));
        }
        operationName = options.operationName;
        params.operationName = operationName;
      }
    }
    if (declaredOperations(query) > 1 && operationName === "") {
      return Promise.reject(bridgeError("INVALID_ARGUMENT"));
    }
    return call("graphql", params);
  }

  // Higher-level APIs require a complete result. Raw graphql() deliberately
  // keeps the entire envelope so callers can handle partial data themselves.
  function fieldResult(result, field) {
    if (result && result.errors != null && !Array.isArray(result.errors)) throw bridgeError("INTERNAL");
    if (result && Array.isArray(result.errors) && result.errors.length > 0) {
      var detail = result.errors[0];
      var code = detail && detail.extensions && detail.extensions.code;
      if (code === "INVALID_INPUT" || code === "VALIDATION_FAILED") {
        code = "INVALID_ARGUMENT";
      } else if (code === "ALREADY_EXISTS") {
        code = "CONFLICT";
      }
      var error = bridgeError(code);
      if (field === "pluginTableOperation" && error.code !== "INTERNAL" &&
        detail && typeof detail.message === "string" && detail.message !== "") {
        error.message = detail.message;
      }
      throw error;
    }
    if (!result || !result.data || !Object.prototype.hasOwnProperty.call(result.data, field)) {
      throw bridgeError("INTERNAL");
    }
    return result.data[field];
  }

  var KV_FIELDS = "{ namespace key value updatedAt expiresAt }";
  var KV_QUERIES = {
    pluginKV: "query PluginKV($namespace: String, $key: String!) {" +
      "pluginKV(namespace: $namespace, key: $key) " + KV_FIELDS + "}",
    pluginKVList: "query PluginKVList($namespace: String, $prefix: String, $first: Int, $after: String) {" +
      "pluginKVList(namespace: $namespace, prefix: $prefix, first: $first, after: $after) {" +
      "entries " + KV_FIELDS + " nextCursor }}",
    setPluginKV: "mutation SetPluginKV($namespace: String, $key: String!, $value: String!, $ttlSeconds: Int) {" +
      "setPluginKV(namespace: $namespace, key: $key, value: $value, ttlSeconds: $ttlSeconds) " + KV_FIELDS + "}",
    deletePluginKV: "mutation DeletePluginKV($namespace: String, $key: String!) {" +
      "deletePluginKV(namespace: $namespace, key: $key) }"
  };

  function isKVName(value) {
    return typeof value === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(value);
  }

  function isKVEntry(entry) {
    return isPlainObject(entry) && isKVName(entry.namespace) && isKVName(entry.key) &&
      typeof entry.value === "string" && typeof entry.updatedAt === "string" &&
      (entry.expiresAt === null || typeof entry.expiresAt === "string");
  }

  async function kvOperation(field, key, value, options) {
    var list = field === "pluginKVList";
    var set = field === "setPluginKV";
    var allowed = list ? ["namespace", "prefix", "first", "after"] : set ? ["namespace", "ttlSeconds"] : ["namespace"];
    if (options === undefined) options = {};
    if (!isPlainObject(options) || Object.keys(options).some(function (name) { return !allowed.includes(name); })) {
      throw bridgeError("INVALID_ARGUMENT");
    }
    var vars = { namespace: options.namespace === undefined ? "default" : options.namespace };
    if (!isKVName(vars.namespace) || (!list && !isKVName(key))) throw bridgeError("INVALID_ARGUMENT");
    if (list) {
      vars.prefix = options.prefix === undefined ? "" : options.prefix;
      vars.first = options.first === undefined ? KV_MAX_PAGE : options.first;
      vars.after = options.after == null ? null : options.after;
      if ((vars.prefix !== "" && !isKVName(vars.prefix)) ||
        (vars.after !== null && vars.after !== "" && !isKVName(vars.after)) ||
        !Number.isInteger(vars.first) || vars.first < 1 || vars.first > KV_MAX_PAGE) {
        throw bridgeError("INVALID_ARGUMENT");
      }
    } else {
      vars.key = key;
    }
    if (set) {
      vars.ttlSeconds = options.ttlSeconds === undefined ? 0 : options.ttlSeconds;
      if (typeof value !== "string" || value.length > KV_MAX_BYTES || /[\ud800-\udfff]/u.test(value) ||
        new TextEncoder().encode(value).byteLength > KV_MAX_BYTES ||
        !Number.isInteger(vars.ttlSeconds) || vars.ttlSeconds < 0 || vars.ttlSeconds > KV_MAX_TTL) {
        throw bridgeError("INVALID_ARGUMENT");
      }
      vars.value = value;
    }
    if (!initPayload) await ready();
    requireSession();
    if (!supports("kv")) throw bridgeError("UNSUPPORTED");
    if ((set || field === "deletePluginKV") && !initPayload.capabilities.canWriteKV) throw bridgeError("FORBIDDEN");
    var result = fieldResult(await graphql(KV_QUERIES[field], vars), field);
    if (list) {
      if (isPlainObject(result) && Array.isArray(result.entries) && result.entries.every(isKVEntry) &&
        (result.nextCursor === null || isKVName(result.nextCursor))) return result;
    } else if (field === "deletePluginKV") {
      if (typeof result === "boolean") return result;
    } else if ((!set && result === null) || isKVEntry(result)) {
      return result;
    }
    throw bridgeError("INTERNAL");
  }

  var kv = Object.freeze({
    getEntry: function (key, options) { return kvOperation("pluginKV", key, null, options); },
    get: async function (key, options) {
      var entry = await kvOperation("pluginKV", key, null, options);
      return entry === null ? null : entry.value;
    },
    set: function (key, value, options) { return kvOperation("setPluginKV", key, value, options); },
    delete: function (key, options) { return kvOperation("deletePluginKV", key, null, options); },
    list: function (options) { return kvOperation("pluginKVList", null, null, options); }
  });

  var TABLE_OPERATION_QUERY =
    "mutation PluginTable($table: String!, $operation: PluginTableCommand!, $args: [JSONRawMessageInput!]!) {" +
    "pluginTableOperation(table: $table, operation: $operation, args: $args)}";

  function openTable(table) {
    if (typeof table !== "string" || !/^[a-z][a-z0-9_]{0,31}$/.test(table)) {
      throw bridgeError("INVALID_ARGUMENT");
    }

    function run(operation, args) {
      return graphql(TABLE_OPERATION_QUERY, { table: table, operation: operation, args: args }).then(function (result) {
        return fieldResult(result, "pluginTableOperation");
      });
    }

    return Object.freeze({
      get: function (id) { return run("GET", [id]); },
      list: function (options) { return run("LIST", options === undefined ? [] : [options]); },
      insert: function (row) { return run("INSERT", [row]); },
      update: function (id, patch) { return run("UPDATE", [id, patch]); },
      upsert: function (options) { return run("UPSERT", [options]); },
      delete: function (id) { return run("DELETE", [id]); }
    });
  }

  function locale() {
    requireSession();
    try {
      return Intl.getCanonicalLocales(initPayload.locale)[0] || "en";
    } catch (err) {
      return "en";
    }
  }

  function createTranslator(messages) {
    if (!isPlainObject(messages)) throw bridgeError("INVALID_ARGUMENT");
    // Match the manifest title fallbacks, per key, including short app locales.
    var language = locale();
    var base = language.split("-")[0];
    var regions = { en: "en-US", zh: "zh-CN", ko: "ko-KR", ja: "ja-JP", fr: "fr-FR", es: "es-ES", ru: "ru-RU" };
    var candidates = Array.from(new Set([language, base, regions[base], "en", "en-US"]));
    var dictionaries = candidates.filter(function (name) {
      return name && Object.prototype.hasOwnProperty.call(messages, name) && isPlainObject(messages[name]);
    }).map(function (name) { return messages[name]; });
    return function translate(key, values) {
      if (typeof key !== "string" || !key || (values !== undefined && !isPlainObject(values))) {
        throw bridgeError("INVALID_ARGUMENT");
      }
      for (var i = 0; i < dictionaries.length; i++) {
        var dictionary = dictionaries[i];
        if (!Object.prototype.hasOwnProperty.call(dictionary, key)) continue;
        var text = dictionary[key];
        if (typeof text !== "string" || !text.trim()) continue;
        return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (placeholder, name) {
          if (!values || !Object.prototype.hasOwnProperty.call(values, name)) return placeholder;
          var value = values[name];
          return typeof value === "string" || Number.isFinite(value) ? String(value) : placeholder;
        });
      }
      return key;
    };
  }

  var i18n = Object.freeze({
    create: createTranslator,
    formatNumber: function (value, options) {
      if (!Number.isFinite(value)) throw bridgeError("INVALID_ARGUMENT");
      return new Intl.NumberFormat(locale(), options).format(value);
    },
    formatDate: function (value, options) {
      if (typeof value !== "number" && typeof value !== "string" && Object.prototype.toString.call(value) !== "[object Date]") {
        throw bridgeError("INVALID_ARGUMENT");
      }
      var date = new Date(value);
      if (!Number.isFinite(date.getTime())) throw bridgeError("INVALID_ARGUMENT");
      return new Intl.DateTimeFormat(locale(), options).format(date);
    }
  });

  // Keep bytes inside the sandbox. Never send the content, a URL or a local
  // path to the parent. Browsers may still block or cancel the download.
  async function saveFile(name, value, json) {
    requireSession();
    if (!supports("files")) throw bridgeError("UNSUPPORTED");
    if (!window.navigator.userActivation.isActive || document.hidden) throw bridgeError("FORBIDDEN");
    var extension = json ? ".json" : ".txt";
    if (typeof name !== "string" || !name.endsWith(extension) ||
      !/^[\p{L}\p{N}][\p{L}\p{M}\p{N}_ .-]{0,95}$/u.test(name.slice(0, -extension.length)) ||
      name.includes("..")) {
      throw bridgeError("INVALID_ARGUMENT");
    }
    var text = value;
    if (json) {
      try {
        text = isJSONValue(value) ? JSON.stringify(value, null, 2) : undefined;
      } catch (err) {
        throw bridgeError("INVALID_ARGUMENT");
      }
    }
    if (typeof text !== "string" || text.length > FILE_MAX_BYTES || /[\ud800-\udfff]/u.test(text)) {
      throw bridgeError("INVALID_ARGUMENT");
    }
    var file = new Blob([text], { type: json ? "application/json;charset=utf-8" : "text/plain;charset=utf-8" });
    if (file.size > FILE_MAX_BYTES) throw bridgeError("INVALID_ARGUMENT");
    var anchor = document.createElement("a");
    var url;
    try {
      url = URL.createObjectURL(file);
      anchor.href = url;
      anchor.download = name;
      document.body.append(anchor);
      anchor.click();
      downloads.set(url, window.setTimeout(function () {
        downloads.delete(url);
        URL.revokeObjectURL(url);
      }, 30000));
    } catch (err) {
      if (url) URL.revokeObjectURL(url);
      throw bridgeError("INVALID_STATE");
    } finally {
      anchor.remove();
    }
  }

  var files = Object.freeze({
    saveText: function (name, text) { return saveFile(name, text, false); },
    saveJSON: function (name, value) { return saveFile(name, value, true); }
  });

  function isSitePath(path) {
    if (typeof path !== "string" || path.length === 0 || path.charAt(0) !== "/") {
      return false;
    }
    if (path.indexOf("//") !== -1 || path.indexOf("\\") !== -1) {
      return false;
    }
    for (var i = 0; i < path.length; i++) {
      var code = path.charCodeAt(i);
      if (code <= 31 || code === 127) {
        return false;
      }
    }
    var origin = ensureOrigin();
    if (!origin) {
      return false;
    }
    var url;
    try {
      url = new URL(path, origin + "/");
    } catch (err) {
      return false;
    }
    return url.origin === origin && url.pathname.charAt(0) === "/";
  }

  function navigate(path) {
    if (!isSitePath(path)) {
      return Promise.reject(bridgeError("INVALID_ARGUMENT"));
    }
    return call("navigate", { path: path });
  }

  function toast(message, options) {
    if (typeof message !== "string" || message.trim() === "") {
      return Promise.reject(bridgeError("INVALID_ARGUMENT"));
    }
    var kind = "info";
    if (options !== undefined && options !== null) {
      if (!isPlainObject(options)) {
        return Promise.reject(bridgeError("INVALID_ARGUMENT"));
      }
      if (options.kind !== undefined) {
        if (options.kind !== "info" && options.kind !== "success" && options.kind !== "warning" && options.kind !== "error") {
          return Promise.reject(bridgeError("INVALID_ARGUMENT"));
        }
        kind = options.kind;
      }
    }
    return call("toast", { message: message, kind: kind });
  }

  function isFetchMethod(method) {
    return method === "GET" || method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
  }

  function fetch(url, init) {
    if (typeof url !== "string" || url === "") {
      return Promise.reject(bridgeError("INVALID_ARGUMENT"));
    }
    var params = { url: url };
    if (init !== undefined) {
      if (!isPlainObject(init)) {
        return Promise.reject(bridgeError("INVALID_ARGUMENT"));
      }
      if (init.method !== undefined) {
        if (!isFetchMethod(init.method)) {
          return Promise.reject(bridgeError("INVALID_ARGUMENT"));
        }
        params.method = init.method;
      }
      if (init.headers !== undefined) {
        if (!isPlainObject(init.headers)) {
          return Promise.reject(bridgeError("INVALID_ARGUMENT"));
        }
        var keys = Object.keys(init.headers);
        var headers = {};
        for (var i = 0; i < keys.length; i++) {
          if (typeof init.headers[keys[i]] !== "string") {
            return Promise.reject(bridgeError("INVALID_ARGUMENT"));
          }
          headers[keys[i]] = init.headers[keys[i]];
        }
        params.headers = headers;
      }
      if (init.body !== undefined) {
        if (typeof init.body !== "string") {
          return Promise.reject(bridgeError("INVALID_ARGUMENT"));
        }
        params.body = init.body;
      }
    }
    return call("fetch", params);
  }

  window.addEventListener("message", onMessage);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  window.addEventListener("pagehide", dispose);
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", refreshContext);
  }

  window.wivre = window.axonhub = {
    ready: ready,
    onInit: onInit,
    onTheme: onTheme,
    getCapabilities: getCapabilities,
    supports: supports,
    getContext: getContext,
    onContext: onContext,
    onDispose: onDispose,
    i18n: i18n,
    files: files,
    graphql: graphql,
    kv: kv,
    tables: Object.freeze({ open: openTable }),
    closeDialog: function () { return call("closeDialog", {}); },
    navigate: navigate,
    toast: toast,
    fetch: fetch
  };
  window.__axonhubDispose = dispose;
})();
