import { expect, request, test as base, type APIRequestContext } from '@playwright/test';

export type CreateCafe = (
  owner: APIRequestContext,
  fields: Record<string, unknown>,
) => Promise<string>;

export const test = base.extend<{ createCafe: CreateCafe }, { adminRequest: APIRequestContext }>({
  adminRequest: [
    async ({}, use, worker) => {
      const admin = await request.newContext({ baseURL: worker.project.use.baseURL });
      try {
        const response = await admin.post('/api/auth/login', {
          data: {
            email: process.env.VITCO_E2E_ADMIN_EMAIL,
            password: process.env.VITCO_E2E_ADMIN_PASSWORD,
          },
        });
        expect(response.status(), await response.text()).toBe(200);
        await use(admin);
      } finally {
        await admin.dispose();
      }
    },
    { scope: 'worker' },
  ],
  createCafe: async ({ adminRequest }, use) => {
    await use(async (owner, fields) => {
      const response = await owner.get('/api/bootstrap');
      expect(response.status(), await response.text()).toBe(200);
      const { user } = (await response.json()) as { user: { id: string } | null };
      if (!user) throw new Error('An authenticated café owner is required.');
      const created = await adminRequest.post('/api/admin/cafe-onboarding', {
        data: { ...fields, owner_id: user.id },
      });
      expect(created.status(), await created.text()).toBe(200);
      return ((await created.json()) as { id: string }).id;
    });
  },
});

export { expect };
