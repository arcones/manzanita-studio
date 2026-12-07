# Cloudflare D1 infrastructure

HCP Terraform Free stores the Terraform state. Use an HCP Terraform workspace named `manzanita-studio` in **Local** execution mode, without a VCS connection. Terraform runs and Cloudflare credentials remain on the operator's machine. GitHub Actions does not need an HCP token or Terraform state.

## One-time state migration

1. Pause other Terraform operations. In HCP Terraform, create the workspace in a Free organization, set execution mode to **Local**, and confirm the workspace has no state. Do not initialize a new D1 database.
2. Keep a private backup of the latest authoritative local `terraform.tfstate` before switching branches. Copy that state into this directory after switching. Do not assume the old Git copy is current. Confirm the snapshot refers to the existing production D1 account, ID and name before uploading it. Keep the backup outside Git.
3. From the repository root, using the Terraform version that produced the snapshot, run:

   ```sh
   terraform login
   export TF_CLOUD_ORGANIZATION='<your HCP Terraform organization name>'
   terraform -chdir=infra/cloudflare init
   ```

   Review the destination and accept the prompt to copy the existing state only if it names the expected organization and workspace. Do not use a force flag, reconfigure away from the local snapshot, or run `apply` to replace missing state.
4. Verify that HCP Terraform shows an uploaded state version and run `terraform -chdir=infra/cloudflare state list`. It must include `cloudflare_d1_database.manzanita_studio`. Compare the remote snapshot's lineage, serial and D1 identifiers with the backup privately before removing the local working copy. Keep the backup private. If migration fails or the values differ, stop before any apply.

Removing the tracked file does not erase it from earlier commits. A history rewrite is separate from this migration.

## SQL migration safety

On `main` only, after verification tests pass, GitHub Actions runs `npm run db:migrate` using the existing Cloudflare configuration and D1 token. Before invoking Wrangler, the script requests the database metadata from Cloudflare under the configured account and rejects any mismatch in UUID or database name. Use a D1 token restricted to the intended Cloudflare account. Branch pushes run tests without applying SQL or deploying to Netlify through GitHub Actions.
