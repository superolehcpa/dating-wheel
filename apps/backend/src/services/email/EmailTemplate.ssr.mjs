import { defineComponent, useSSRContext, mergeProps } from "vue";
import { ssrRenderAttrs, ssrInterpolate, ssrRenderAttr } from "vue/server-renderer";
const _sfc_main = /* @__PURE__ */ defineComponent({
  __name: "EmailTemplate",
  props: {
    siteName: { type: String, required: true },
    publicName: { type: String, required: true },
    contentBody: { type: String, required: true },
    callToActionLabel: { type: String, required: true },
    callToActionUrl: { type: String, required: true },
    fallbackHint: { type: String, required: true },
    fallbackUrl: { type: String, required: true },
    footer: { type: String, required: false },
    unsubscribeUrl: { type: String, required: false },
    unsubscribeLabel: { type: String, required: false }
  },
  setup(__props, { expose: __expose }) {
    __expose();
    const __returned__ = {};
    Object.defineProperty(__returned__, "__isScriptSetup", { enumerable: false, value: true });
    return __returned__;
  }
});
const _export_sfc = (sfc, props) => {
  const target = sfc.__vccOpts || sfc;
  for (const [key, val] of props) {
    target[key] = val;
  }
  return target;
};
function _sfc_ssrRender(_ctx, _push, _parent, _attrs, $props, $setup, $data, $options) {
  _push(`<div${ssrRenderAttrs(mergeProps({ style: { "margin": "0", "padding": "0", "background": "#f6f7f9" } }, _attrs))}><!-- Preheader (hidden, shows in some inbox previews) --><!-- <div
      style="
        display: none;
        max-height: 0;
        overflow: hidden;
        opacity: 0;
        color: transparent;
        visibility: hidden;
      "
    >
      Hello {{ publicName }} — quick action needed.
    </div> --><table role="presentation" class="outer" cellpadding="0" cellspacing="0"><tbody><tr><td class="center"><table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0"><tbody><tr><td class="header"><div class="appName">${ssrInterpolate($props.siteName)}</div></td></tr><tr><td class="body"><div class="content">${ssrInterpolate($props.contentBody)}</div><table role="presentation" class="ctaTable" cellpadding="0" cellspacing="0"><tbody><tr><td class="ctaCell"><a${ssrRenderAttr("href", $props.callToActionUrl)} class="ctaButton">${ssrInterpolate($props.callToActionLabel)}</a></td></tr></tbody></table><p class="fallback">${ssrInterpolate($props.fallbackHint)} <br><a${ssrRenderAttr("href", $props.fallbackUrl)} class="link">${ssrInterpolate($props.fallbackUrl)}</a></p></td></tr><tr><td class="footer">`);
  if ($props.footer) {
    _push(`<div>${ssrInterpolate($props.footer)}</div>`);
  } else {
    _push(`<!---->`);
  }
  if ($props.unsubscribeUrl) {
    _push(`<div class="unsubscribe"><a${ssrRenderAttr("href", $props.unsubscribeUrl)} class="link">${ssrInterpolate($props.unsubscribeLabel)}</a></div>`);
  } else {
    _push(`<!---->`);
  }
  _push(`</td></tr></tbody></table></td></tr></tbody></table></div>`);
}
const _sfc_setup = _sfc_main.setup;
_sfc_main.setup = (props, ctx) => {
  const ssrContext = useSSRContext();
  (ssrContext.modules || (ssrContext.modules = /* @__PURE__ */ new Set())).add("src/services/email/EmailTemplate.vue");
  return _sfc_setup ? _sfc_setup(props, ctx) : void 0;
};
const EmailTemplate = /* @__PURE__ */ _export_sfc(_sfc_main, [["ssrRender", _sfc_ssrRender], ["__file", "/Users/mila/opencupid/apps/backend/src/services/email/EmailTemplate.vue"]]);
export {
  EmailTemplate as default
};
