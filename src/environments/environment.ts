export interface HostEnvironment {
  production: boolean;
  apiBaseUrl: string;
  appwrite: {
    endpoint: string;
    projectId: string;
    databaseId: string;
    bucketId: string;
  };
}

export const environment: HostEnvironment = {
  production: false,
  apiBaseUrl: '/api/v1',
  appwrite: {
    endpoint: 'https://cloud.appwrite.io/v1',
    projectId: 'lxvos-cloud-os',
    databaseId: 'verdigris_webos_db',
    bucketId: 'verdigris_storage_bucket',
  },
};
