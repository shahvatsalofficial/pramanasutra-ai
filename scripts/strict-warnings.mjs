// Fail the process when Node reports a warning. ExperimentalWarning stays a warning:
// coverage mode emits one, and it is not a defect in this program.
process.on('warning', (warning) => {
  if (warning.name === 'ExperimentalWarning') return;
  console.error(warning.stack || warning.message);
  process.exitCode = 1;
});
