// Issue #428 prototype: the lecture route re-exported the subject page from
// inside a client Suspense boundary, which cannot wrap a server component.
// The folder-level loading.tsx already provides the spinner.
export { default } from "../../page";
