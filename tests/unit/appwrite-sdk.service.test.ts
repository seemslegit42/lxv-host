import { describe, expect, it } from 'bun:test';
import { AppwriteException } from 'node-appwrite';
import { AppwriteServerSdkService } from '../../src/server/appwrite-sdk.service';

function encodeUnsignedJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('AppwriteServerSdkService', () => {
  it('resolves actor via x-actor-id and Bearer JWT headers', async () => {
    const sdk = new AppwriteServerSdkService({
      endpoint: 'https://cloud.appwrite.io/v1',
      projectId: 'verdigris-test',
      apiKey: '',
    });

    const headerActor = await sdk.resolveActor({ 'x-actor-id': '  usr_marcus_chen  ' });
    expect(headerActor.userId).toBe('usr_marcus_chen');
    expect(headerActor.authMethod).toBe('workspace_operator');
    expect(headerActor.teamIds).toContain('team_devops');

    const jwtToken = encodeUnsignedJwt({
      sub: 'usr_elena_rostova',
      email: 'elena@verdigris.io',
      name: 'Elena Rostova',
    });
    const jwtActor = await sdk.resolveActor({ authorization: `Bearer ${jwtToken}` });
    expect(jwtActor.userId).toBe('usr_elena_rostova');
    expect(jwtActor.email).toBe('elena@verdigris.io');
    expect(jwtActor.authMethod).toBe('bearer_jwt');
    expect(jwtActor.teamIds).toContain('team_enterprise_alpha');
  });

  it('trims strings, normalizes empty optional descriptions to null, and CRUDs projects and items', async () => {
    const sdk = new AppwriteServerSdkService({ apiKey: '' });
    const actor = await sdk.resolveActor({ 'x-actor-id': 'usr_operator_7842' });

    const createdProject = await sdk.createProject(actor, {
      name: '  Edge Control Mesh  ',
      description: '   ',
      teamId: 'team_enterprise_alpha',
    });
    expect(createdProject.name).toBe('Edge Control Mesh');
    expect(createdProject.description).toBeNull();
    expect(createdProject.createdBy).toBe('usr_operator_7842');
    expect(createdProject.teamId).toBe('team_enterprise_alpha');

    const fetchedProject = await sdk.getProject(actor, createdProject.$id);
    expect(fetchedProject.$id).toBe(createdProject.$id);

    const updatedProject = await sdk.updateProject(actor, createdProject.$id, {
      name: '  Updated Control Mesh  ',
      description: '  Multi-region synced  ',
      status: 'archived',
    });
    expect(updatedProject.name).toBe('Updated Control Mesh');
    expect(updatedProject.description).toBe('Multi-region synced');
    expect(updatedProject.status).toBe('archived');

    const createdItem = await sdk.createItem(actor, {
      title: '  Verify RLS Rules  ',
      description: '',
      projectId: createdProject.$id,
      teamId: 'team_enterprise_alpha',
    });
    expect(createdItem.title).toBe('Verify RLS Rules');
    expect(createdItem.description).toBeNull();

    const items = await sdk.listItems(actor, 'team_enterprise_alpha');
    expect(items.some((item) => item.$id === createdItem.$id)).toBe(true);

    await sdk.deleteItem(actor, createdItem.$id);
    await expect(sdk.getItem(actor, createdItem.$id)).rejects.toBeInstanceOf(AppwriteException);

    await sdk.deleteProject(actor, createdProject.$id);
    await expect(sdk.getProject(actor, createdProject.$id)).rejects.toBeInstanceOf(AppwriteException);
  });

  it('enforces team RBAC and ownership isolation (403 on unauthorized access)', async () => {
    const sdk = new AppwriteServerSdkService({ apiKey: '' });
    const outsider = await sdk.resolveActor({ 'x-actor-id': 'usr_outsider_99' });

    await expect(sdk.listProjects(outsider, 'team_restricted_sec')).rejects.toMatchObject({
      code: 403,
    });

    await expect(
      sdk.createProject(outsider, {
        name: 'Unauthorized Team Project',
        teamId: 'team_restricted_sec',
      }),
    ).rejects.toMatchObject({
      code: 403,
    });

    await expect(sdk.getProject(outsider, 'prj_alpha_mesh')).rejects.toMatchObject({
      code: 403,
    });
  });

  it('rejects immutable column modifications with AppwriteException 400', async () => {
    const sdk = new AppwriteServerSdkService({ apiKey: '' });
    const actor = await sdk.resolveActor({ 'x-actor-id': 'usr_operator_7842' });

    for (const field of ['$id', '$createdAt', '$updatedAt', 'createdBy', 'teamId']) {
      await expect(
        sdk.updateProject(actor, 'prj_alpha_mesh', { [field]: 'tampered_value' }),
      ).rejects.toMatchObject({
        code: 400,
      });
    }
  });

  it('roundtrips Storage upload and dataUrl download while blocking non-owners with 403', async () => {
    const sdk = new AppwriteServerSdkService({ apiKey: '' });
    const owner = await sdk.resolveActor({ 'x-actor-id': 'usr_operator_7842' });
    const outsider = await sdk.resolveActor({ 'x-actor-id': 'usr_outsider_99' });

    const uploaded = await sdk.uploadFile(owner, {
      fileName: 'telemetry-snapshot.json',
      mimeType: 'application/json',
      base64Data: `data:application/json;base64,${Buffer.from('{"ok":true}').toString('base64')}`,
    });

    const downloaded = await sdk.getFileDataUrl(owner, { fileId: uploaded.fileId });
    expect(downloaded.fileName).toBe('telemetry-snapshot.json');
    expect(downloaded.dataUrl).toStartWith('data:application/json;base64,');

    const decoded = Buffer.from(downloaded.dataUrl.split(',')[1], 'base64').toString('utf8');
    expect(decoded).toBe('{"ok":true}');

    await expect(sdk.getFileDataUrl(outsider, { fileId: uploaded.fileId })).rejects.toMatchObject({
      code: 403,
    });
    await expect(sdk.deleteFile(outsider, uploaded.fileId)).rejects.toMatchObject({
      code: 403,
    });

    await sdk.deleteFile(owner, uploaded.fileId);
    await expect(sdk.getFileDataUrl(owner, { fileId: uploaded.fileId })).rejects.toMatchObject({
      code: 404,
    });
  });

  it('creates and invalidates SSR sessions via session cookies', async () => {
    const sdk = new AppwriteServerSdkService({
      projectId: 'verdigris-unit',
      apiKey: '',
    });

    const session = await sdk.createSsrSession('bmanmarlow@gmail.com', 'pass1234');
    expect(session.user.userId).toBe('usr_operator_7842');
    expect(session.user.authMethod).toBe('session_cookie');

    const cookieHeader = `${sdk.getSessionCookieName()}=${encodeURIComponent(session.secret)}`;
    const resolved = await sdk.resolveActor({ cookie: cookieHeader });
    expect(resolved.userId).toBe('usr_operator_7842');
    expect(resolved.authMethod).toBe('session_cookie');

    await sdk.deleteSsrSession(session.secret);
    const afterLogout = await sdk.resolveActor({
      cookie: cookieHeader,
      'x-actor-id': 'usr_fallback',
    });
    expect(afterLogout.userId).toBe('usr_fallback');
    expect(afterLogout.authMethod).toBe('workspace_operator');
  });

  it('computes Xi Economy burn and PoA rewards accurately', () => {
    const sdk = new AppwriteServerSdkService({ apiKey: '' });
    const baselineBefore = sdk.getXiFloor();

    const burn = sdk.burnXi({
      customerId: 'cust_alpha',
      xiUnits: 100,
      reason: 'inference_batch',
      isElasticAccess: true,
    });
    expect(burn.xiUnitsBurned).toBe(135);
    expect(burn.remainingReservePool).toBe(baselineBefore.activeReservePool - 135);

    const reward = sdk.calculatePoAReward({
      contributorId: 'contrib_telemetry',
      datasetWeightNk: 2,
      qualityFactorFk: 0.9,
      efficacyImpactEdata: 1.5,
    });
    expect(reward.contributorId).toBe('contrib_telemetry');
    expect(reward.rewardXi).toBe(324);
  });
});
