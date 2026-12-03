# Production web assets

Build a specific commit from the repository root with Node 24, npm and Python 3. Replace `COMMIT_SHA` with the full commit ID.

```sh
npm run release:prepare -- COMMIT_SHA
```

The default output is `outputs/releases/<full-commit>/trisavia.tar.gz`. Pass an absolute path as the second argument to choose another destination. The command prints the app version, full commit, SHA-256 and archive path. Record the checksum with the candidate and verify it on the deployment host. Package preparation runs locally. Deploy the same artifact once the user approves the candidate version and commit.

The script exports that commit into a new temporary directory, installs its locked build dependencies, runs `npm run build:web`, and validates `dist/web/manifest.json`. It ships the complete build and source inputs, never the caller's `dist`, untracked files, credentials, fixtures or `node_modules`. A failed install, build or manifest check fails the release. Archive order, timestamps and permissions are normalized for reproducible bytes and service-user readability.

After extracting a release and making the existing private M1 configuration available, start the same single application with:

```sh
WEB_ASSET_MODE=production node apps/platform/server.ts
```

The service template includes this environment setting. Production startup rejects missing, modified or stale pages, assets, build inputs, or an app version that differs from `package.json`; it does not build or fall back to source HTML. Development defaults to `WEB_ASSET_MODE=source`.

Only current manifest-listed `/assets/build/<name>-<sha16>.<ext>` files receive a one-year immutable public cache policy. Other public static files use ETag revalidation. HTML, `/owner`, Agent instructions, authenticated responses and APIs remain `no-store`. Anonymous JSON/SVG and other supported text responses may use gzip; private authenticated responses are not compressed here. Security headers, containment checks and missing-file responses remain enforced.

For future `trisavia.kjwlabs.com` vhost deployments, apply or verify `ops/trisavia-proxy.patch` on the reviewed candidate configuration. It preserves `If-None-Match` for public static routes and permits 12 MiB only on the Avatar draft upload path; the default 32 KiB limit, TLS and `/intro` configuration stay intact. Do not apply it again if both fixes are already present, and never overwrite the current Trisavia vhost with the historical `ops/openresty-domain.conf` template for `world.kjwlabs.com`. Validate the candidate with the site's `nginx -t` and perform a graceful reload only with deployment authorization. Both fixes are already deployed; adding this patch to source performs no configuration change or reload.

The original patch baseline has SHA256 `ab646e060ce355f5dcdbb9f085d397a2dd13880caffc58d1ac501ff38579e887`; its patched result is `f0a48aaa384ccb89e85dd7f00eb41e931d973df04535b64167e7fe3419968429`. Work on a staged copy, verify that baseline hash when unchanged, and review any other candidate edits before applying. Require exact context matching and stop on any rejected hunk; never install a partially patched candidate:

```sh
patch --batch --forward --fuzz=0 --dry-run /path/to/staged/agents-era-trisavia.conf ops/trisavia-proxy.patch
patch --batch --forward --fuzz=0 /path/to/staged/agents-era-trisavia.conf ops/trisavia-proxy.patch
```

This source/template change performs no deployment. UAT source, configuration and service changes require the user's separate explicit review approval.
