# EXP 7: Real-Time Web Application using WebSockets

**FitLife AI**  
**Course:** Web Programming IV  
**Title source:** The approved Siddharth-24CS409 sample observation record.

## Aim

Relay authenticated workout activity between FitLife AI sessions using Socket.IO.

## Technologies

Node.js and Express, Socket.IO server and client, Firebase Authentication and Firebase Admin SDK, React and TypeScript, Node.js test runner.

## Implementation

This experiment maps to the current FitLife AI implementation. Its behavior and limitations are recorded in the observation record and `Output/EVIDENCE_STATUS.md`.

## Folder structure

```text
EXP 7/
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

No FitLife AI application screenshot is included for this experiment. See `Output/EVIDENCE_STATUS.md` for the evidence still required. No image from the sample repository is used.

## Result and limitations

Authenticated Socket.IO validation and UID room isolation pass the synthetic integration test. Real browser reconnection and live two-session delivery are not claimed.
