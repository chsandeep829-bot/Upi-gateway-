"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Palette, ShieldCheck } from "lucide-react";

const themes = [
  { id:"cricket", name:"Stadium Cricket", mood:"Floodlights, deep navy and electric blue", colors:["#061b48","#0878ff","#f7d54a"], icon:"🏏" },
  { id:"purple-bloom", name:"Purple Bloom", mood:"Orchid petals, violet glow and elegant gold", colors:["#210b31","#a12cff","#f4b5ff"], icon:"🌸" },
  { id:"royal-gold", name:"Royal Gold", mood:"Ivory marble, crown gold and warm black", colors:["#fff5df","#d5a33a","#21160a"], icon:"👑" },
  { id:"neon-shield", name:"Neon Shield", mood:"Cyber blue, glowing circuits and security", colors:["#031a35","#00d9ff","#1d66ff"], icon:"🛡️" },
  { id:"forest", name:"Forest Green", mood:"Fresh leaves, natural wood and emerald", colors:["#092b19","#42a83c","#d4a66a"], icon:"🌿" },
  { id:"heritage", name:"Indian Heritage", mood:"Sunset saffron, temple stone and maroon", colors:["#6c260f","#ff9c34","#f5d39a"], icon:"🛕" },
  { id:"cosmic", name:"Cosmic Orbit", mood:"Midnight galaxy, blue orbit and violet light", colors:["#080c3b","#315cff","#ed77ff"], icon:"🌌" },
  { id:"black-gold", name:"Black & Gold", mood:"Quilted black, polished gold and luxury", colors:["#101014","#e5ae36","#fff0bd"], icon:"✦" },
  { id:"aurora", name:"Neon Aurora", mood:"Blue-purple aurora waves and vivid gradients", colors:["#07113f","#286bff","#d52dff"], icon:"💠" },
  { id:"festive", name:"Festive Royal", mood:"Deep plum, lotus accents and festive gold", colors:["#300d39","#a72f9f","#ffd05b"], icon:"🪷" }
];

export default function CheckoutDesignStudio() {
  const [selected, setSelected] = useState("cricket");
  const [copied, setCopied] = useState(false);
  const active = themes.find(theme => theme.id === selected) || themes[0];
  async function copyTheme() {
    try {
      await navigator.clipboard.writeText("?theme=" + selected);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setCopied(false); }
  }
  return <section className="design-studio">
    <div className="design-studio-intro">
      <div><div className="eyebrow"><Palette size={14}/> CHECKOUT EXPERIENCE STUDIO</div><h2>10 premium checkout themes</h2><p>Choose a visual style for your hosted checkout. Every theme keeps the same real order data, QR payload, UPI actions and server-verified payment status.</p></div>
      <div className="design-studio-secure"><ShieldCheck size={17}/> Payment logic stays unchanged</div>
    </div>
    <div className="design-theme-grid">
      {themes.map((theme,index)=><button type="button" key={theme.id} className={selected===theme.id?"design-theme-card selected":"design-theme-card"} onClick={()=>setSelected(theme.id)}>
        <div className={"design-theme-art theme-"+theme.id} style={{background:"linear-gradient(145deg,"+theme.colors[0]+","+theme.colors[1]+")"}}>
          <span className="design-art-icon">{theme.icon}</span><span className="design-art-title">Payment</span><span className="design-art-secure">✓ Secure</span>
          <div className="design-art-summary"><small>ORDER SUMMARY</small><strong>₹499.00</strong><span>Order ID · RC20251205001</span></div>
          <div className="design-art-qr"><span>▦</span><small>SCAN & PAY</small></div>
          <div className="design-art-pay">Pay by UPI →</div>
        </div>
        <span className="design-theme-meta"><strong>{String(index+1).padStart(2,"0")} · {theme.name}</strong><small>{theme.mood}</small></span>
        {selected===theme.id&&<span className="design-selected"><Check size={13}/> Selected</span>}
      </button>)}
    </div>
    <div className={"design-live-preview theme-"+active.id}>
      <div className="design-preview-copy"><div className="eyebrow">SELECTED CHECKOUT DESIGN</div><h3>{active.icon} {active.name}</h3><p>{active.mood}. This theme is available on the public checkout route with a theme query parameter.</p><div className="design-preview-actions"><button type="button" onClick={()=>void copyTheme()}><Copy size={15}/>{copied?"Copied":"Copy theme parameter"}</button><span>?theme={active.id}</span></div></div>
      <div className="design-preview-phone"><div className="design-phone-top">‹ <strong>Payment</strong><span>✓ Secure</span></div><div className="design-phone-order"><small>ORDER SUMMARY</small><strong>₹499.00</strong><span>Order ID · RC20251205001</span></div><div className="design-phone-choice">Choose UPI app <div><b>Ⓟ</b><b>G</b><b>Paytm</b><b>•••</b></div></div><div className="design-phone-qr">▦<small>SCAN & PAY</small></div><div className="design-phone-button">Pay by UPI →</div><small className="design-phone-safe">🔒 100% Secure · Verified status</small></div>
    </div>
    <p className="design-studio-note">To apply a theme to a payment link, append the copied parameter to its checkout URL, for example <code>/checkout/YOUR_TOKEN?theme={active.id}</code>. Payment verification is not affected by theme selection.</p>
  </section>;
}
