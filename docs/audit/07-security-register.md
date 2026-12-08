# 07 · Security register

Security findings and their status. One row per finding; a row is closed with the PR that fixes it. Launch gate: open P0/P1 findings = 0 (#142).

| ID     | Severity | Finding                                                                                                                                                                                                                          | Found in    | Status               |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------- |
| SEC-01 | P1       | CSV upload memory amplification: `parseTableChunks` repeats the header in every row's chunk in the API process, so a 1 MB CSV (1 MiB header, 300 rows) grew RSS by ~660 MB. Fix: CSV output byte budget before chunks are built. | #460 → #474 | Closed by #PR_NUMBER |
