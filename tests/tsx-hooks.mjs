// Lets a test render the real components: .tsx files are compiled by the
// project's own TypeScript, CSS modules become their class names.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const CSS = 'data:text/javascript,export default new Proxy({}, { get: (_, k) => String(k) })';
// Sign-in is not what a render test looks at, and Clerk only loads inside Next.
const CLERK = 'data:text/javascript,const none=()=>null;export const useUser=()=>({isLoaded:true,isSignedIn:false,user:null});export const useAuth=()=>({isLoaded:true,isSignedIn:false,userId:null});export const useClerk=()=>({loaded:false,signOut:async()=>{},handleEmailLinkVerification:async()=>{}});export const useSignIn=()=>({isLoaded:false});export const useSignUp=()=>({isLoaded:false});export const ClerkFailed=none,ClerkLoaded=none,ClerkLoading=none,ClerkProvider=none,SignIn=none,SignInButton=none,SignUp=none,SignUpButton=none,UserButton=none;';
export async function resolve(specifier, context, next) {
  if (specifier === '@clerk/nextjs') return { url: CLERK, shortCircuit: true };
  if (specifier === '@clerk/nextjs/errors') return { url: 'data:text/javascript,export const isEmailLinkError=()=>false;export const EmailLinkErrorCodeStatus={Expired:"expired",Failed:"failed"};', shortCircuit: true };
  if (specifier.endsWith('.css')) return { url: CSS, shortCircuit: true };
  if (/^\.\.?\//.test(specifier) && !context.parentURL?.includes('/node_modules/')) {
    try {
      return await next(specifier, context);
    } catch {
      return next(`${specifier}.tsx`, context);
    }
  }
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (!url.endsWith('.tsx')) return next(url, context);
  const path = fileURLToPath(url);
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), { fileName: path, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return { format: 'module', source: outputText, shortCircuit: true };
}
