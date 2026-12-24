# EXP 2: Building REST APIs with Express.js and MongoDB

**FitLife AI**
**Course:** Web Programming IV

## Aim

Use Express routes and Mongoose services to expose validated, authenticated FitLife AI API operations.

## Technologies

Node.js and Express 5, TypeScript and Mongoose, MongoDB Atlas, Firebase Admin SDK, Node.js test runner.

## Implementation

This experiment maps to the current FitLife AI implementation. Its behavior and limitations are recorded in the observation record and `Output/EVIDENCE_STATUS.md`.

## Folder structure

```text
EXP 2/
  Readme.md
  Observation Record.docx
  Observation Record.pdf
  Source Code/SOURCE_INDEX.txt and relevant copied source
  Output/verification.txt
  Output/EVIDENCE_STATUS.md
```

## Install and run

From the repository root, install and run the frontend with `npm install` and `npm run dev`. In a separate terminal, run `cd backend`, `npm install`, and `npm run dev`. Use private local environment files based on the example templates; they are not included in this folder.

## Verification command

```powershell
cd backend; npm test
```

Results are summarized in `Output/verification.txt`. Automated or synthetic results are not described as live browser, Firebase, MongoDB, or cloud results.

## Relevant source

See `Source Code/SOURCE_INDEX.txt` for original paths and SHA-256 checks. Shared application files may appear in more than one experiment because they implement more than one documented feature.

## Screenshots

`api-health-response-2026-12-20.png` shows a local API health response. It is backend health evidence, not a tracker CRUD or authenticated browser screenshot.

## Result and limitations

REST routes, validation and UID-scoped service operations are implemented and covered by synthetic tests. No live tracker CRUD result is claimed.
