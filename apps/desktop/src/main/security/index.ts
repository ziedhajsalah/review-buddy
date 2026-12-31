/** Public API of `src/main/security`: other modules import only from here. */
export {
  APP_HOST,
  APP_SCHEME,
  APP_URL,
  appFilePath,
  isExternalWebUrl,
  isRendererUrl,
  rendererCsp,
} from "./security.ts";
