# License texts for packages that ship none

A few npm packages in the app's bundle declare a license in their
`package.json` but ship no license file. The build's third-party notices
(`vite.plugins.ts`) read the text for such a package from `<package-name>.txt`
here, and only when the package has no license file of its own. A package
with neither still stops the build.
