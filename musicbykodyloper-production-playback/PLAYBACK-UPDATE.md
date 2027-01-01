# Music by Kody Loper — production-source playback update

## Baseline and scope
This archive is based on the downloaded Cloud Run production source, not a fresh dependency resolution. package.json and package-lock.json are byte-for-byte identical to that deployed archive. The server, all backend modules, Firebase client configuration, Firestore rules, and Studio dashboard are also unchanged. The original Node 24 Dockerfile is retained with one additional build gate: npm run lint. The Git and Cloud upload ignore files have been restored, with common credential patterns excluded. No real environment files or audio recordings are included.

The second uploaded AI Studio archive included a separate playback rewrite. This merge uses one tested playback controller and incorporates valid video ID mapping, optional original audio URLs, and unknown-duration handling from the newer catalog approach. It does not install a second competing engine.

## Playback
Select a song. If the track has an independently hosted authorized HTTPS audioUrl, it can play through native audio. Otherwise a valid YouTube video ID is used by the official visible YouTube iframe. The player remains visible while playing YouTube, and pauses when hidden or the browser tab is backgrounded. You may need to press Play on the video due to browser autoplay rules. If no valid media exists, the website reports that playback is unavailable. No synthetic sound, media extraction, or fake playback progress is used. Decorative equalizer animations are not measured audio. Songs with only Shorts available play those clips, not an invented full recording. Original audio files can be added separately later.

## Verification performed
- Five mocked tests passed for source selection, YouTube lifecycle, autoplay/error handling, visibility, and native audio events.
- Standalone strict TypeScript checks of the engine and catalog passed.
- Package manifest and lock dependency declarations match. The lock, backend, Firebase config and Studio files were compared against production source byte-for-byte.
- Full application npm build and live browser playback have not been verified in this environment (npm registry unavailable). The Dockerfile runs npm ci, the Vite build and TypeScript validation before deployment. A successful remote build still does not establish that all videos are embeddable or that every browser permits autoplay.

## Browser-only deployment to the existing service
1. Extract the complete archive. In the existing private GitHub repository jsyjamie-lang/Music-by-Kody-Loper, create a branch named playback-fix from main. Upload the extracted files and folders at the repository root (not the ZIP or an enclosing directory). Ensure package.json, package-lock.json, Dockerfile, .dockerignore, .gitignore, .gcloudignore and src/ are in the correct locations. Do not upload actual .env files, keys or credentials. Check existing tracked files separately: ignore rules do not untrack old files.
2. Review the branch diff before merging. This package is based on the deployed source, so retain any separately developed changes on GitHub only after reviewing them. Confirm no old alternate player implementation is still referenced and no secrets are present. If the repository already has a deployment trigger, merging may deploy automatically.
3. Merge into main when ready. In Cloud Run > existing musicbykodyloper service > Source > Connect to repo, choose the existing repository and configure branch ^main$, Dockerfile, /Dockerfile. Save only when main has the reviewed update. Connection can trigger a build. Verify build account permissions if needed; do not grant broad secret access to build identities.
4. Check Cloud Build history and Cloud Run revision status. Check that the existing runtime service account, pinned secrets, environment variables, access settings and production URL are retained. If the trigger fails to build, inspect its logs; do not recreate the service. If the new revision is faulty, use Cloud Run Revision History > Manage traffic to route back to the prior working revision.
5. Test at the existing production URL: actual music, pause/resume, seek, volume, next/previous, mobile layout, browser back/forward, unavailable video message, sign-in and Studio. Test on multiple embeddable videos. Do not change OAuth scopes just to enable playback.

No cloud or GitHub resources have been modified by this archive preparation.
