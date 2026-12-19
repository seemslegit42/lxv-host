/**
 * Production-ready, strictly typed Appwrite GraphQL client supporting:
 * - HTTP GET queries
 * - HTTP POST application/json (single operation & batch array)
 * - HTTP POST application/graphql (raw document)
 * - HTTP POST multipart/form-data (GraphQL Multipart Request spec)
 * - Deterministic `$` <-> `_` model parameter prefix translation
 */

export interface GraphQLOperation<TVariables extends Record<string, unknown> = Record<string, unknown>> {
  query: string;
  operationName?: string;
  variables?: TVariables;
}

export interface GraphQLErrorLocation {
  line: number;
  column: number;
}

export interface GraphQLErrorItem {
  message: string;
  path?: ReadonlyArray<string | number>;
  locations?: ReadonlyArray<GraphQLErrorLocation>;
  extensions?: Record<string, unknown>;
}

export interface GraphQLResponse<TData = Record<string, unknown>> {
  data?: TData | null;
  errors?: ReadonlyArray<GraphQLErrorItem>;
}

export interface GraphQLClientConfig {
  endpoint: string;
  projectId: string;
  jwt?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class GraphQLExecutionError extends Error {
  public readonly errors: ReadonlyArray<GraphQLErrorItem>;
  public readonly partialData: unknown;

  constructor(errors: ReadonlyArray<GraphQLErrorItem>, partialData: unknown = null) {
    const summary = errors.map((e) => e.message).join(' | ');
    super(`GraphQL execution error: ${summary}`);
    this.name = 'GraphQLExecutionError';
    this.errors = errors;
    this.partialData = partialData;
  }
}

const RESERVED_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Translates REST system keys (`$id`, `$tableId`, `$createdAt`) into GraphQL `_` fields.
 */
export function normalizeRestKeyToGraphQL(key: string): string {
  return key.startsWith('$') ? `_${key.slice(1)}` : key;
}

/**
 * Sanitizes variables object to prevent prototype pollution before serialization.
 */
export function sanitizeVariables<T extends Record<string, unknown>>(input: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (RESERVED_POLLUTION_KEYS.has(k)) {
      continue;
    }
    if (v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Blob)) {
      clean[k] = sanitizeVariables(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean as T;
}

export class AppwriteGraphQLClient {
  private readonly endpoint: string;
  private readonly projectId: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private jwt?: string;

  constructor(config: GraphQLClientConfig) {
    this.endpoint = config.endpoint.replace(/\/+$/, '');
    this.projectId = config.projectId;
    this.jwt = config.jwt;
    this.timeoutMs = config.timeoutMs ?? 5000;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  public setJWT(jwt: string | undefined): void {
    this.jwt = jwt;
  }

  private buildHeaders(contentType?: string): Record<string, string> {
    const headers: Record<string, string> = {
      'X-Appwrite-Project': this.projectId,
      Accept: 'application/json',
      'x-sdk-graphql': 'true',
    };
    if (contentType) {
      headers['Content-Type'] = contentType;
    }
    if (this.jwt) {
      headers['X-Appwrite-JWT'] = this.jwt;
    }
    return headers;
  }

  private async executeFetch(url: string, init: RequestInit): Promise<Response> {
    const signal = AbortSignal.timeout(this.timeoutMs);
    const response = await this.fetchImpl(url, { ...init, signal });
    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status} ${response.statusText}: ${bodyText}`);
    }
    return response;
  }

  /**
   * Executes a read-only GraphQL query over HTTP GET.
   */
  public async getQuery<TData = Record<string, unknown>>(
    operation: GraphQLOperation,
  ): Promise<GraphQLResponse<TData>> {
    if (/^\s*mutation\b/i.test(operation.query)) {
      throw new Error('ERR_METHOD_DISALLOWED: GraphQL mutations cannot be executed over HTTP GET.');
    }
    const url = new URL(`${this.endpoint}/graphql`);
    url.searchParams.set('query', operation.query);
    if (operation.operationName) {
      url.searchParams.set('operationName', operation.operationName);
    }
    if (operation.variables) {
      url.searchParams.set('variables', JSON.stringify(sanitizeVariables(operation.variables)));
    }

    const res = await this.executeFetch(url.toString(), {
      method: 'GET',
      headers: this.buildHeaders(),
    });
    return (await res.json()) as GraphQLResponse<TData>;
  }

  /**
   * Executes a single GraphQL operation via POST application/json.
   */
  public async postJson<TData = Record<string, unknown>>(
    operation: GraphQLOperation,
  ): Promise<GraphQLResponse<TData>> {
    const payload: GraphQLOperation = {
      query: operation.query,
      ...(operation.operationName ? { operationName: operation.operationName } : {}),
      ...(operation.variables ? { variables: sanitizeVariables(operation.variables) } : {}),
    };

    const res = await this.executeFetch(`${this.endpoint}/graphql`, {
      method: 'POST',
      headers: this.buildHeaders('application/json'),
      body: JSON.stringify(payload),
    });
    return (await res.json()) as GraphQLResponse<TData>;
  }

  /**
   * Executes an array of independent GraphQL queries/mutations via POST application/json.
   */
  public async postBatch<TData = Record<string, unknown>>(
    operations: ReadonlyArray<GraphQLOperation>,
  ): Promise<ReadonlyArray<GraphQLResponse<TData>>> {
    if (operations.length === 0) {
      throw new Error('ERR_EMPTY_BATCH: Batch array must contain at least one operation.');
    }
    if (operations.length > 20) {
      throw new Error('ERR_BATCH_LIMIT: Batch array cannot exceed 20 operations per request.');
    }

    const sanitized = operations.map((op) => ({
      query: op.query,
      ...(op.operationName ? { operationName: op.operationName } : {}),
      ...(op.variables ? { variables: sanitizeVariables(op.variables) } : {}),
    }));

    const res = await this.executeFetch(`${this.endpoint}/graphql`, {
      method: 'POST',
      headers: this.buildHeaders('application/json'),
      body: JSON.stringify(sanitized),
    });
    return (await res.json()) as ReadonlyArray<GraphQLResponse<TData>>;
  }

  /**
   * Executes a raw GraphQL document via POST application/graphql.
   */
  public async postRawGraphQL<TData = Record<string, unknown>>(
    rawQuery: string,
  ): Promise<GraphQLResponse<TData>> {
    if (!rawQuery.trim()) {
      throw new Error('ERR_EMPTY_QUERY: Raw GraphQL body cannot be empty.');
    }
    const res = await this.executeFetch(`${this.endpoint}/graphql`, {
      method: 'POST',
      headers: this.buildHeaders('application/graphql'),
      body: rawQuery,
    });
    return (await res.json()) as GraphQLResponse<TData>;
  }

  /**
   * Executes a GraphQL mutation with file uploads via POST multipart/form-data.
   */
  public async postMultipart<TData = Record<string, unknown>>(
    operation: GraphQLOperation,
    filesByVariablePath: Record<string, Blob>,
  ): Promise<GraphQLResponse<TData>> {
    const variables = sanitizeVariables({ ...(operation.variables ?? {}) });
    const mapPayload: Record<string, string[]> = {};
    const formData = new FormData();

    const entries = Object.entries(filesByVariablePath);
    entries.forEach(([varPath, blob], index) => {
      const fileKey = String(index);
      const cleanPath = varPath.startsWith('variables.') ? varPath : `variables.${varPath}`;
      const varField = cleanPath.replace(/^variables\./, '');
      variables[varField] = null;
      mapPayload[fileKey] = [cleanPath];
      formData.append(fileKey, blob, `upload_${index}.bin`);
    });

    const operationsPayload: GraphQLOperation = {
      query: operation.query,
      ...(operation.operationName ? { operationName: operation.operationName } : {}),
      variables,
    };

    const orderedForm = new FormData();
    orderedForm.append('operations', JSON.stringify(operationsPayload));
    orderedForm.append('map', JSON.stringify(mapPayload));
    entries.forEach(([_, blob], index) => {
      orderedForm.append(String(index), blob, `upload_${index}.bin`);
    });

    const res = await this.executeFetch(`${this.endpoint}/graphql`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: orderedForm,
    });
    return (await res.json()) as GraphQLResponse<TData>;
  }
}
