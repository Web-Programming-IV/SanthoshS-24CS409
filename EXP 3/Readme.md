# EXP 3: Building the Frontend with React

**FitLife AI**  
**Course:** Web Programming IV  
**Title source:** The approved Siddharth-24CS409 sample observation record.

## Aim

Render FitLife AI dashboards, tracker views, forms, and charts using React components and application state.

## Technologies

React 19 and TypeScript, Vite, Recharts and Lucide React, CSS and Tailwind CSS.

## Implementation

This experiment maps to the current FitLife AI implementation. Its behavior and limitations are recorded in the observation record and `Output/EVIDENCE_STATUS.md`.

## Folder structure

```text
EXP 3/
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
npm run build; npm run lint
```

Results are summarized in `Output/verification.txt`. Automated or synthetic results are not described as live browser, Firebase, MongoDB, or cloud results.

## Relevant source

See `Source Code/SOURCE_INDEX.txt` for original paths and SHA-256 checks. Shared application files may appear in more than one experiment because they implement more than one documented feature.

## Screenshots

Six genuine FitLife AI interface screenshots are included in `Output/` and inserted in the editable observation record and its PDF: dashboard overview, dashboard activity and nutrition, workout planner, featured workouts, nutrition empty state, and meal suggestions. These capture visible interface states; they do not establish authenticated account persistence or responsive behavior across devices. No image from the sample repository is used.

## Result and limitations

The React application and chart views compile, and the listed interface states are documented with screenshots. Authenticated persistence and a complete responsive visual review remain unverified.
