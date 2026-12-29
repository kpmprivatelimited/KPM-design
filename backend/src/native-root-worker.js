// The existing public and scheduled handlers stay in index.js unchanged.
// Named RPC has no public HTTP route and is disabled by default.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { enrollmentNativeRoot } from './account-auth/central-root-enrollment.mjs';
export { default } from './index.js';

export class CentralRootVerifier extends WorkerEntrypoint {
  async verifyEnrollment(input) {
    return enrollmentNativeRoot(this.env, input);
  }
}
