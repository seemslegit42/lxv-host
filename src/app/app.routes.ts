import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'uat',
    loadComponent: () =>
      import('./components/apps/uat-portal/uat-portal.component').then((m) => m.UatPortalComponent),
  },
  {
    path: 'feedback',
    loadComponent: () =>
      import('./components/apps/feedback-hub/feedback-hub.component').then((m) => m.FeedbackHubComponent),
  },
  // GenOffice remote applications — lazy-loaded via Native Federation loadRemoteModule.
  // Each route renders a GenOffice app inside an error boundary so a remote
  // crash cannot bring down the host shell.
  {
    path: 'genoffice',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'shell' },
  },
  {
    path: 'genoffice/docs',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'docs' },
  },
  {
    path: 'genoffice/sheets',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'sheets' },
  },
  {
    path: 'genoffice/slides',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'slides' },
  },
  {
    path: 'genoffice/pdf',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'pdf' },
  },
  {
    path: 'genoffice/markdown',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'markdown' },
  },
  {
    path: 'genoffice/html',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'html' },
  },
  {
    path: 'genoffice/whiteboard',
    loadComponent: () =>
      import('./components/genoffice/genoffice-remote-loader.component').then(
        (m) => m.GenOfficeRemoteLoaderComponent,
      ),
    data: { remoteApp: 'whiteboard' },
  },
];
