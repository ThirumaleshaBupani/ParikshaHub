# Read API load test

The recorded run completed **900 of 900 requests successfully**. The workload covers read requests. It does not measure payment writes, allocation contention, upload throughput or PDF generation capacity.

## Reproduce

Start the default stack and verify the backend health endpoint on port 5000. Record the machine, active data set and competing workloads when comparing runs. The command writes a new results file, so preserve any earlier report you need.

```powershell
node load-tests/read-load.mjs
Get-Content load-results.json -Raw
git diff -- load-results.json
```

Review the [workload](../load-tests/read-load.mjs) and [raw measurements](../load-results.json) together. Use the recorded duration and latency fields when comparing tests. The success count alone cannot determine requests per second, latency percentiles or the maximum number of concurrent users.
