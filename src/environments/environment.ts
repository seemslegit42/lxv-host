export interface WebOsEnvironment {
  production: boolean;
  apiBaseUrl: string;
  appwrite: {
    endpoint: string;
    projectId: string;
    databaseId: string;
    bucketId: string;
  };
}

export const environment: WebOsEnvironment = {
  production: false,
  apiBaseUrl: '/api/v1',
  appwrite: {
    endpoint: 'https://cloud.appwrite.io/v1',
    projectId: 'verdigris-cloud-os',
    databaseId: 'verdigris_webos_db',
    bucketId: 'verdigris_storage_bucket',
  },
};
