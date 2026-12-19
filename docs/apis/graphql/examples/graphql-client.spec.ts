import { describe, it, expect } from 'vitest';
import {
  AppwriteGraphQLClient,
  normalizeRestKeyToGraphQL,
  sanitizeVariables,
} from './graphql-client';

describe('AppwriteGraphQLClient Specification Suite', () => {
  it('normalizes REST $-prefixed system fields to GraphQL _-prefixed fields', () => {
    expect(normalizeRestKeyToGraphQL('$id')).toBe('_id');
    expect(normalizeRestKeyToGraphQL('$tableId')).toBe('_tableId');
    expect(normalizeRestKeyToGraphQL('$createdAt')).toBe('_createdAt');
    expect(normalizeRestKeyToGraphQL('email')).toBe('email');
  });

  it('strips prototype-pollution keys from GraphQL variables', () => {
    const dirty = JSON.parse('{"email":"elena@verdigris.io","__proto__":{"admin":true},"constructor":{"bad":1}}') as Record<string, unknown>;
    const clean = sanitizeVariables(dirty);
    expect(clean.email).toBe('elena@verdigris.io');
    expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(clean, 'constructor')).toBe(false);
  });

  it('executes GET query with encoded query, operationName, and variables', async () => {
    let capturedUrl = '';
    let capturedMethod = '';

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedMethod = init?.method ?? '';
      return new Response(
        JSON.stringify({ data: { localeGet: { ip: '203.0.113.42', country: 'United States' } } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const client = new AppwriteGraphQLClient({
      endpoint: 'https://nyc.cloud.appwrite.io/v1',
      projectId: 'verdigris_prod_01',
      fetchImpl: mockFetch,
    });

    const result = await client.getQuery({
      query: 'query GetLocale { localeGet { ip country } }',
      operationName: 'GetLocale',
      variables: { region: 'us-east' },
    });

    expect(capturedMethod).toBe('GET');
    expect(capturedUrl).toContain('/v1/graphql?');
    expect(capturedUrl).toContain('operationName=GetLocale');
    expect(result.data).toEqual({ localeGet: { ip: '203.0.113.42', country: 'United States' } });
  });

  it('rejects GraphQL mutations over HTTP GET', async () => {
    const client = new AppwriteGraphQLClient({
      endpoint: 'https://nyc.cloud.appwrite.io/v1',
      projectId: 'verdigris_prod_01',
    });

    await expect(
      client.getQuery({ query: 'mutation UpdateName { accountUpdateName(name: "Test") { _id } }' }),
    ).rejects.toThrow('ERR_METHOD_DISALLOWED');
  });

  it('executes JSON Array batching with mixed queries and partial failure envelope', async () => {
    let capturedBody = '';
    const mockFetch: typeof fetch = async (_input, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify([
          {
            data: { accountGet: null },
            errors: [{ message: 'User (role: guest) missing scope (account)', path: ['accountGet'] }],
          },
          {
            data: { localeGet: { ip: '203.0.113.42' } },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const client = new AppwriteGraphQLClient({
      endpoint: 'https://nyc.cloud.appwrite.io/v1',
      projectId: 'verdigris_prod_01',
      fetchImpl: mockFetch,
    });

    const responses = await client.postBatch([
      { query: 'query GetAccount { accountGet { email } }' },
      { query: 'query GetLocale { localeGet { ip } }' },
    ]);

    expect(Array.isArray(JSON.parse(capturedBody))).toBe(true);
    expect(responses).toHaveLength(2);
    expect(responses[0].errors?.[0].path).toEqual(['accountGet']);
    expect(responses[1].data).toEqual({ localeGet: { ip: '203.0.113.42' } });
  });

  it('constructs compliant multipart/form-data operations and map parts for file uploads', async () => {
    let capturedFormData: FormData | undefined;
    const mockFetch: typeof fetch = async (_input, init) => {
      capturedFormData = init?.body as FormData;
      return new Response(
        JSON.stringify({
          data: { storageCreateFile: { _id: 'file_01', name: 'diagram.png', sizeOriginal: 12 } },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const client = new AppwriteGraphQLClient({
      endpoint: 'https://nyc.cloud.appwrite.io/v1',
      projectId: 'verdigris_prod_01',
      jwt: 'jwt_token_value',
      fetchImpl: mockFetch,
    });

    const blob = new Blob(['binary-image'], { type: 'image/png' });
    const res = await client.postMultipart(
      {
        query:
          'mutation Upload($bucketId: String!, $fileId: String!, $file: InputFile!) { storageCreateFile(bucketId: $bucketId, fileId: $fileId, file: $file) { _id name sizeOriginal } }',
        operationName: 'Upload',
        variables: { bucketId: 'docs_assets_v1', fileId: 'unique()', file: null },
      },
      { file: blob },
    );

    expect(capturedFormData).toBeInstanceOf(FormData);
    const ops = JSON.parse(String(capturedFormData?.get('operations'))) as {
      variables: Record<string, unknown>;
    };
    const map = JSON.parse(String(capturedFormData?.get('map'))) as Record<string, string[]>;
    expect(ops.variables.file).toBeNull();
    expect(map).toEqual({ '0': ['variables.file'] });
    expect(capturedFormData?.get('0')).toBeInstanceOf(Blob);
    expect(res.data).toEqual({
      storageCreateFile: { _id: 'file_01', name: 'diagram.png', sizeOriginal: 12 },
    });
  });

  it('sends raw query body with application/graphql content type', async () => {
    let capturedHeaders: Record<string, string> = {};
    const mockFetch: typeof fetch = async (_input, init) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({ data: { accountGet: { _id: 'usr_01', email: 'elena@verdigris.io' } } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const client = new AppwriteGraphQLClient({
      endpoint: 'https://nyc.cloud.appwrite.io/v1',
      projectId: 'verdigris_prod_01',
      fetchImpl: mockFetch,
    });

    const res = await client.postRawGraphQL('query GetAccount { accountGet { _id email } }');
    expect(capturedHeaders['Content-Type']).toBe('application/graphql');
    expect(res.data).toEqual({ accountGet: { _id: 'usr_01', email: 'elena@verdigris.io' } });
  });
});
