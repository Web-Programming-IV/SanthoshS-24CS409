# EXP 4: Firebase Authentication and Protected API Routes

**FitLife AI**
**Course:** Web Programming IV

## Aim

Authenticate FitLife AI users and protect backend operations using the application authentication system.

## Technologies

React and Firebase Web SDK, Node.js and Express, Firebase Admin SDK, TypeScript.

## Implementation

This experiment maps to the current FitLife AI implementation. Its behavior and limitations are recorded in the observation record and `Output/EVIDENCE_STATUS.md`.

## Folder structure

```text
EXP 4/
  Readme.md
  Observation Record.docx
  Observation Record.pdf
  Observation Record previous export.pdf (archived earlier export)
  Source Code/SOURCE_INDEX.txt and relevant copied source
  Output/verification.txt
  Output/EVIDENCE_STATUS.md
```

## Install and run

From the repository root, install and run the frontend with `npm install` and `npm run dev`. In a separate terminal, run `cd backend`, `npm install`, and `npm run dev`. Use private local environment files based on the example templates; they are not included in this folder.

## Verification command

```powershell
npm run test:profile; cd backend; npm test
```

Results are summarized in `Output/verification.txt`. Automated or synthetic results are not described as live browser, Firebase, MongoDB, or cloud results.

## Relevant source

See `Source Code/SOURCE_INDEX.txt` for original paths and SHA-256 checks. Shared application files may appear in more than one experiment because they implement more than one documented feature.

## Screenshots

`Output/firebase-sign-in-providers.png` is included in the editable observation record and the current `Observation Record.pdf`. The two additional source screenshots in `Output/` show the auth route and token verification middleware. They document code/configuration only, not successful live sign-in or an issued Firebase ID token. The canonical PDF now matches the corrected Firebase title and DOCX; the prior JWT export is preserved as a backup.

## Result and limitations

The implementation uses Firebase Authentication and verifies Firebase ID tokens. FitLife AI uses Firebase Authentication and verifies Firebase ID tokens. The provider configuration and source screenshots document setup and implementation; successful live sign-in remains unverified.
