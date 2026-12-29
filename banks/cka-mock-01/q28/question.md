Namespace `eridanus` runs Deployment `settlement`: one Pod with three
containers, `gateway`, `audit` and `metrics`.

Shortly after it first started, `gateway` stopped with an error and was
restarted. It runs normally now. Before it stopped, it printed an error
code.

1. Write that error code, and nothing else, to
   `/opt/course/28/error-code`.

2. Write to `/opt/course/28/denied.log` every line that container `audit`
   has logged with the word `DENIED` in capitals: only those lines, in the
   order they were logged, exactly as the container printed them.

Do not change or delete anything in Namespace `eridanus`.
