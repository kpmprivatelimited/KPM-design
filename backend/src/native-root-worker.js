// Additive native Worker wrapper. Existing index fetch/scheduled code unchanged.
import { WorkerEntrypoint } from 'cloudflare:workers';
import original from './index.js';
import { enrollmentNativeRoot } from './account-auth/central-root-enrollment.mjs';
import { authorizeMarketplace, redeemMarketplace } from './account-auth/marketplace-owner-authority.mjs';
import { inWindow, now } from './account-auth/central-owner-protocol.mjs';

export class CentralRootVerifier extends WorkerEntrypoint {
  async verifyEnrollment(input) { return inWindow(this.env,'CENTRAL_OWNER_HANDOFF',now()) ? enrollmentNativeRoot(this.env, input) : null; }
}
export class CentralOwnerTransport extends WorkerEntrypoint {
  async redeemCode(input) { return redeemMarketplace(input, this.env); }
}
export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/api/auth/account/central-owner/authorize' && request.method === 'POST') {
      return authorizeMarketplace(request, env);
    }
    return original.fetch(request, env, ctx);
  },
  async scheduled(controller, env, ctx) { return original.scheduled(controller, env, ctx); }
};
