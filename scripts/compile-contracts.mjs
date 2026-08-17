import { compileContracts } from "../core/compile.mjs";

try {
  const result = await compileContracts({ write: true });
  console.log(`Compiled ${result.base.experienceKinds.length} shared kinds and ${Object.keys(result.extensions).length} extension.`);
  console.log(`Manifest ${result.manifest.compiledHash}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
