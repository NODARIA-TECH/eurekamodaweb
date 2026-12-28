"use strict";exports.id=9192,exports.ids=[9192],exports.modules={80620:(e,a,t)=>{t.d(a,{F:()=>i});var o=t(71615);function i(){let e=process.env.EUREKA_BASE_URL;if(!e){let a=(0,o.headers)(),t=a.get("x-forwarded-host")||a.get("host")||"eurekamoda.com",i=a.get("x-forwarded-proto")||(t.startsWith("localhost")?"http":"https");e=`${i}://${t}`}return e.replace(/\/+$/,"")}},34814:(e,a,t)=>{t.d(a,{FU:()=>w,W0:()=>j,Zv:()=>v,k2:()=>y,lw:()=>h,ww:()=>E,xW:()=>k});var o=t(31528),i=t(75581),r=t(9056),n=t(19137);let d=e=>String(e??"").replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]),l=e=>(e/100).toLocaleString("es-ES",{style:"currency",currency:"EUR"}),s=e=>`${e.qty} \xd7 ${e.name}${e.size||e.color?` (${[e.size&&`talla ${e.size}`,e.color].filter(Boolean).join(", ")})`:""}`;function c(e){let a=e.shipping;return a?[a.name,a.line1,a.line2,[a.postalCode,a.city].filter(Boolean).join(" "),a.state&&a.state!==a.city?a.state:"",a.country&&"ES"!==a.country?a.country:""].filter(e=>!!e&&!!e.trim()):[]}function p(e,a,t,o){return`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${d(a)}</title></head>
<body style="margin:0;padding:0;background:#F4EEE3;font-family:Helvetica,Arial,sans-serif;color:#2A2018">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4EEE3;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFDF8;border-radius:18px;overflow:hidden;border:1px solid #E7DCC8">
<tr><td align="center" style="padding:30px 28px 6px"><img src="${d(e)}/eureka-logo.png" width="150" alt="EUREKA" style="display:block;width:150px;max-width:55%;height:auto;border:0"></td></tr>
<tr><td style="padding:8px 32px 0" align="center">
<h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:27px;line-height:1.25;color:#2A2018">${d(a)}</h1>
<p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#5B4E3F">${t}</p>
</td></tr>
<tr><td style="padding:20px 32px 26px">${o}</td></tr>
<tr><td style="padding:18px 28px;background:#F7F1E6;border-top:1px solid #EFE5D4" align="center">
<p style="margin:0;font-size:12px;line-height:1.6;color:#8C7E6A">EUREKA \xb7 Moda de mujer \xb7 \xc9cija<br><a href="${d(e)}" style="color:#8C7650">eurekamoda.com</a> \xb7 ${d(r.E.email)}</p>
</td></tr></table></td></tr></table></body></html>`}function m(e){let a=e.items.map(e=>`<tr><td style="padding:7px 0;border-bottom:1px solid #EFE5D4;font-size:14px;color:#2A2018">${d(s(e))}</td><td align="right" style="padding:7px 0;border-bottom:1px solid #EFE5D4;font-size:14px;white-space:nowrap">${l(e.price*e.qty)}</td></tr>`).join(""),t=[];(null!=e.shippingCost||(0,n.$d)(e))&&t.push(`<tr><td style="padding:6px 0;font-size:14px;color:#5B4E3F">${(0,n.$d)(e)?"Recogida en tienda":"Env\xedo"}</td><td align="right" style="font-size:14px">${e.shippingCost?l(e.shippingCost):"Gratis"}</td></tr>`),e.discount&&t.push(`<tr><td style="padding:6px 0;font-size:14px;color:#5B4E3F">Descuento</td><td align="right" style="font-size:14px">−${l(e.discount)}</td></tr>`);let o=e.amountPaid??e.total;return`<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${a}${t.join("")}
<tr><td style="padding:10px 0 0;font-size:15px;font-weight:bold">Total</td><td align="right" style="padding:10px 0 0;font-size:15px;font-weight:bold">${l(o)}</td></tr></table>`}let u=(e,a)=>`<div style="margin-top:18px;padding:14px 16px;background:#FBF6EC;border:1px solid #EFE5D4;border-radius:12px"><p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#8C7650">${e}</p><div style="font-size:14px;line-height:1.55;color:#2A2018">${a}</div></div>`,g=(e,a)=>`<p style="margin:22px 0 0;text-align:center"><a href="${d(e)}" style="display:inline-block;background:#2A2018;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:bold;letter-spacing:1px;padding:13px 28px;border-radius:999px">${d(a)}</a></p>`,x=(e,a)=>`${e}/seguimiento?ref=${encodeURIComponent(a.ref)}&email=${encodeURIComponent(a.customerEmail||"")}`,b=()=>u("Recogida en tienda",`<b>${d(n.fj.direccion)}</b><br>${d(n.fj.nota)}`);function f(e){if(!e.carrier&&!e.trackingNumber)return"";let a=e.trackingNumber?e.trackingUrl?`<a href="${d(e.trackingUrl)}" style="color:#2A2018;font-weight:bold">${d(e.trackingNumber)}</a>`:`<b>${d(e.trackingNumber)}</b>`:"";return u("Env\xedo",[e.carrier?d(e.carrier):"",a?`N\xba de seguimiento: ${a}`:""].filter(Boolean).join("<br>"))}let $=e=>[e.carrier,e.trackingNumber&&`N\xba de seguimiento: ${e.trackingNumber}`,e.trackingUrl].filter(Boolean).join("\n");async function h(e,a){if((0,o.Tl)())try{a.customerEmail&&!a.emails?.confirmacion&&(await (0,o.Yb)({to:a.customerEmail,...function(e,a){let t=p(e,"\xa1Te la guardamos!",`Tu reserva <b>${d(a.ref)}</b> est\xe1 hecha. Te la guardamos <b>${n.Kn} d\xedas</b> en la tienda: p\xe1sate, pru\xe9batela si quieres y la pagas all\xed.`,m(a)+u("Pago",`Al recogerla, en la tienda: <b>${l(a.total)}</b> (tarjeta o efectivo). No has pagado nada por adelantado.`)+u("D\xf3nde",`<b>${d(n.fj.direccion)}</b><br>Di la referencia <b>${d(a.ref)}</b> o tu nombre al llegar. Si no puedes venir, responde a este correo y lo hablamos.`)+g(x(e,a),"Ver mi reserva")),o=`\xa1Te la guardamos!

Reserva ${a.ref} \xb7 la guardamos ${n.Kn} d\xedas.
${a.items.map(s).join("\n")}
A pagar en la tienda: ${l(a.total)} (tarjeta o efectivo)

D\xf3nde: ${n.fj.direccion}
Di la referencia ${a.ref} o tu nombre al llegar.

Ver tu reserva: ${x(e,a)}

EUREKA \xb7 eurekamoda.com`;return{subject:`Reserva ${a.ref} confirmada: te la guardamos ${n.Kn} d\xedas \xb7 EUREKA`,html:t,text:o}}(e,a)})).ok&&await (0,i.L8)(a.id,"confirmacion"),y()&&!a.emails?.tienda&&(await (0,o.Yb)({to:y(),...function(e,a){let t=[a.customerName,a.customerEmail,a.phone].filter(Boolean).map(e=>d(String(e))).join("<br>"),o=p(e,`Nueva reserva ${a.ref}`,`<b>Ap\xe1rtala</b>: la clienta pasar\xe1 a recogerla y pagarla en la tienda (${l(a.total)}). Se la guardamos ${n.Kn} d\xedas.`,m(a)+u("Clienta",t||"—")+u("Qu\xe9 hacer","1) Aparta las prendas. 2) Si quieres avisarla, m\xe1rcala \xabListo para recoger\xbb en el panel y le llega un email. 3) Al recogerla, c\xf3brala en el TPV como una venta normal y m\xe1rcala \xabRecogido y pagado\xbb. Si no viene, canc\xe9lala en el panel y la prenda vuelve a estar a la venta en la web.")+g(`${e}/admin/pedidos/${a.id}`,"Ver la reserva")),i=`Nueva reserva ${a.ref} (paga en tienda) \xb7 ${l(a.total)}

${a.items.map(s).join("\n")}

Clienta: ${[a.customerName,a.customerEmail,a.phone].filter(Boolean).join(" \xb7 ")}

Ap\xe1rtala. Al recogerla, c\xf3brala en el TPV y m\xe1rcala \xabRecogido y pagado\xbb. Si no viene en ${n.Kn} d\xedas, canc\xe9lala en el panel.

${e}/admin/pedidos/${a.id}`;return{subject:`Nueva RESERVA ${a.ref} \xb7 paga en tienda \xb7 ${l(a.total)}`,html:o,text:i}}(e,a),replyTo:a.customerEmail||void 0})).ok&&await (0,i.L8)(a.id,"tienda")}catch(e){console.error("[pedidos] Email de reserva",a.ref,e?.message)}}let y=()=>(process.env.SHOP_NOTIFY_EMAIL||process.env.MAIL_REPLY_TO||r.E.email).trim();async function E(e,a){if((0,o.Tl)())try{if(a.customerEmail&&!a.emails?.confirmacion){let t=function(e,a){let t=(0,n.$d)(a),o=t?[]:c(a),i=p(e,"\xa1Gracias por tu compra!",t?`Hemos recibido tu pedido <b>${d(a.ref)}</b> y ya lo estamos preparando. Te avisaremos por email cuando est\xe9 listo para recoger en la tienda.`:`Hemos recibido tu pedido <b>${d(a.ref)}</b> y ya lo estamos preparando. Te avisaremos cuando salga hacia tu casa.`,m(a)+(t?b():o.length?u("Env\xedo a",o.map(d).join("<br>")):"")+g(x(e,a),"Seguir mi pedido")+`<p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#5B4E3F;text-align:center">\xbfAlguna duda? Responde a este correo o escr\xedbenos a ${d(r.E.email)}.</p>`),f=`\xa1Gracias por tu compra!

Pedido ${a.ref}
${a.items.map(s).join("\n")}
Total: ${l(a.amountPaid??a.total)}
${t?`
Recogida en tienda: ${n.fj.direccion}
${n.fj.nota}
`:o.length?"\nEnv\xedo a:\n"+o.join("\n")+"\n":""}
Sigue tu pedido: ${x(e,a)}

EUREKA \xb7 eurekamoda.com`;return{subject:`Pedido ${a.ref} confirmado \xb7 EUREKA`,html:i,text:f}}(e,a);(await (0,o.Yb)({to:a.customerEmail,...t})).ok&&await (0,i.L8)(a.id,"confirmacion")}if(y()&&!a.emails?.tienda){let t=function(e,a){let t=(0,n.$d)(a),o=t?[]:c(a),i=[a.customerName,a.customerEmail,a.phone].filter(Boolean).map(e=>d(String(e))).join("<br>"),r=p(e,`Nuevo pedido ${a.ref}`,`Pagado: <b>${l(a.amountPaid??a.total)}</b>`,m(a)+u("Clienta",i||"—")+(t?u("Entrega","<b>RECOGIDA EN TIENDA</b> \xb7 la clienta pasar\xe1 a por \xe9l. M\xe1rcalo \xabListo para recoger\xbb cuando est\xe9 preparado y le llega el aviso."):u("Enviar a",o.length?o.map(d).join("<br>"):"Sin direcci\xf3n"))+g(`${e}/admin/pedidos`,"Ver en el panel")),x=`Nuevo pedido ${a.ref} \xb7 ${l(a.amountPaid??a.total)}

${a.items.map(s).join("\n")}

Clienta: ${[a.customerName,a.customerEmail,a.phone].filter(Boolean).join(" \xb7 ")}${t?"\nRECOGIDA EN TIENDA":`
Enviar a:
${o.join("\n")||"—"}`}

${e}/admin/pedidos`;return{subject:`Nuevo pedido ${a.ref}${t?" (recogida en tienda)":""} \xb7 ${l(a.amountPaid??a.total)}`,html:r,text:x}}(e,a);(await (0,o.Yb)({to:y(),...t,replyTo:a.customerEmail||void 0})).ok&&await (0,i.L8)(a.id,"tienda")}}catch(e){console.error("[pedidos] Email de pedido",a.ref,e?.message)}}async function v(e,a,t){if(!(0,o.Tl)()||!a.customerEmail)return!1;let i=(0,n.Cf)(a.status,(0,n.$d)(a),(0,n.qy)(a)),r=p(e,`Tu pedido ${a.ref}: ${i.toLowerCase()}`,t?d(t).replace(/\n/g,"<br>"):`El estado de tu pedido ha cambiado a <b>${d(i)}</b>.`,m(a)+((0,n.$d)(a)?b():f(a))+g(x(e,a),"Ver mi pedido")),l=`Tu pedido ${a.ref}: ${i}

${t||""}

${a.items.map(s).join("\n")}
${$(a)?"\n"+$(a)+"\n":""}
Ver tu pedido: ${x(e,a)}

EUREKA \xb7 eurekamoda.com`;try{return(await (0,o.Yb)({to:a.customerEmail,subject:`Tu pedido ${a.ref}: ${i.toLowerCase()} \xb7 EUREKA`,html:r,text:l})).ok}catch{return!1}}async function k(e,a){if(!(0,o.Tl)()||!a.customerEmail||a.emails?.enviado)return!1;try{let t=await (0,o.Yb)({to:a.customerEmail,...function(e,a){if((0,n.$d)(a))return function(e,a){let t=(0,n.qy)(a)?` Lo pagas all\xed mismo al recogerlo (tarjeta o efectivo): <b>${l(a.total)}</b>.`:"",o=p(e,"Tu pedido est\xe1 listo para recoger",`Tu pedido <b>${d(a.ref)}</b> ya est\xe1 preparado. Puedes pasar a recogerlo por la tienda cuando quieras, en horario de apertura.${t}`,m(a)+u("D\xf3nde recogerlo",`<b>${d(n.fj.direccion)}</b><br>Di la referencia <b>${d(a.ref)}</b> o tu nombre al llegar.`)+g(x(e,a),"Ver mi pedido")),i=`Tu pedido ${a.ref} est\xe1 listo para recoger.${(0,n.qy)(a)?` Lo pagas al recogerlo: ${l(a.total)}.`:""}

${a.items.map(s).join("\n")}

Rec\xf3gelo en: ${n.fj.direccion}
Di la referencia ${a.ref} o tu nombre al llegar.

Ver tu pedido: ${x(e,a)}

EUREKA \xb7 eurekamoda.com`;return{subject:`Tu pedido ${a.ref} est\xe1 listo para recoger \xb7 EUREKA`,html:o,text:i}}(e,a);let t=p(e,"Tu pedido va de camino",`Tu pedido <b>${d(a.ref)}</b> ya ha salido de la tienda. Pronto lo tendr\xe1s contigo.`,m(a)+f(a)+g(a.trackingUrl||x(e,a),a.trackingUrl?"Seguir el env\xedo":"Seguir mi pedido")),o=`Tu pedido ${a.ref} ya ha salido de la tienda.

${a.items.map(s).join("\n")}
${$(a)?"\n"+$(a)+"\n":""}
Sigue tu pedido: ${x(e,a)}

EUREKA \xb7 eurekamoda.com`;return{subject:`Tu pedido ${a.ref} va de camino \xb7 EUREKA`,html:t,text:o}}(e,a)});return t.ok&&await (0,i.L8)(a.id,"enviado"),t.ok}catch(e){return console.error("[pedidos] Email de env\xedo",a.ref,e?.message),!1}}async function w(e,a,t){if(!a.customerEmail||!(0,o.Tl)())return!1;let r=(a.customerName||"").split(" ")[0],l=`${m({...a,shippingCost:void 0,discount:void 0})}
<p style="margin:22px 0 0;text-align:center"><a href="${d(t)}" style="display:inline-block;background:#2A2018;color:#FFFDF8;text-decoration:none;padding:14px 28px;border-radius:999px;font-size:14px;letter-spacing:.08em;text-transform:uppercase">Terminar mi compra</a></p>
<p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#5B4E3F;text-align:center">\xbfAlguna duda con la talla, el env\xedo o el pago? Responde a este email o escr\xedbenos y te ayudamos.<br>Si vives cerca, puedes <b>recogerlo gratis en la tienda</b> (${d(n.fj.direccion)}).</p>
<p style="margin:16px 0 0;font-size:11px;line-height:1.5;color:#8C7E6A;text-align:center">Te escribimos porque empezaste un pedido en eurekamoda.com. Es el \xfanico recordatorio: no te enviaremos m\xe1s.</p>`,c=await (0,o.Yb)({to:a.customerEmail,subject:`${r?r+", \xbf":"\xbf"}se te qued\xf3 algo en la cesta? 🛍️`,html:p(e,"Tu pedido te est\xe1 esperando",`${r?`Hola, ${d(r)}. `:""}Vimos que empezaste a pagar y no terminaste. Te lo hemos guardado: con un clic lo retomas donde lo dejaste.`,l),text:`${r?`Hola, ${r}. `:""}Tu pedido en EUREKA te est\xe1 esperando:
${a.items.map(s).join("\n")}

Terminar mi compra: ${t}

Es el \xfanico recordatorio que te enviaremos.`}).catch(()=>({ok:!1}));return c.ok&&await (0,i.L8)(a.id,"recuperacion"),c.ok}async function j(e,a){if(!(0,o.Tl)())return!1;let t=`${e}/admin/mensajes?c=${encodeURIComponent(a.conversationId)}`,i="persona"===a.event?"Una clienta quiere hablar contigo":"Te han vuelto a escribir en el chat",r=`${a.texto?`<blockquote style="margin:0;padding:14px 18px;background:#F6F1E7;border-radius:12px;font-size:15px;line-height:1.55;color:#2A2018">\xab${d(a.texto)}\xbb</blockquote>`:""}
${a.contacto?`<p style="margin:14px 0 0;font-size:13px;color:#5B4E3F">Contacto que ha dejado: <b>${d(a.contacto)}</b></p>`:""}
<p style="margin:22px 0 0;text-align:center"><a href="${d(t)}" style="display:inline-block;background:#2A2018;color:#FFFDF8;text-decoration:none;padding:14px 28px;border-radius:999px;font-size:14px;letter-spacing:.08em;text-transform:uppercase">Contestar en el panel</a></p>
<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#8C7E6A;text-align:center">Le llega a la clienta en el mismo chat de la web mientras siga con la p\xe1gina abierta. Si ya se fue y dej\xf3 email o tel\xe9fono, escr\xedbele por ah\xed.</p>`;return(await (0,o.Yb)({to:y(),subject:`💬 ${i} \xb7 EUREKA`,html:p(e,i,"Desde el chat de eurekamoda.com.",r),text:`${i} (chat de eurekamoda.com)

${a.texto?`\xab${a.texto}\xbb

`:""}${a.contacto?`Contacto: ${a.contacto}

`:""}Contestar: ${t}`}).catch(()=>({ok:!1}))).ok}},12630:(e,a,t)=>{t.d(a,{B:()=>d,Q:()=>l});var o=t(75581),i=t(62121),r=t(96224),n=t(34814);async function d(e,a){let t=await (0,o.pY)(e.id)||(e.metadata?.orderId?await (0,o.co)(e.metadata.orderId):void 0);if(!t)return{paid:!1};if("paid"!==e.payment_status&&"no_payment_required"!==e.payment_status)return{order:t,paid:"pendiente"!==t.status&&"cancelado"!==t.status};let i=e.customer_details,d=await (0,o.Wt)(t.id,{customerEmail:i?.email||void 0,customerName:i?.name||void 0,phone:i?.phone||void 0,shipping:function(e){let a=e.collected_information?.shipping_details||e.shipping_details,t=a?.address;if(t)return{name:a.name||void 0,line1:t.line1||void 0,line2:t.line2||void 0,postalCode:t.postal_code||void 0,city:t.city||void 0,state:t.state||void 0,country:t.country||void 0}}(e),amountPaid:e.amount_total??void 0,shippingCost:e.total_details?.amount_shipping||Math.max(0,(e.amount_subtotal??t.total)-t.total),discount:e.total_details?.amount_discount||void 0});return d.ok&&d.order&&await (0,n.ww)(a,d.order),d.ok&&d.order&&!d.order.syncedAt&&!d.alreadyPaid&&await s(d.order).catch(()=>{}),d.ok&&d.order&&!d.alreadyPaid&&await (0,r.H3)("pedido",(d.order.amountPaid??d.order.total)/100,`${d.order.ref}${"recogida"===d.order.delivery?" \xb7 recogida":""}`),{order:d.order||t,paid:!!d.ok}}async function l(e){let a=await (0,o.pY)(e.id)||(e.metadata?.orderId?await (0,o.co)(e.metadata.orderId):void 0);a&&"pendiente"===a.status&&await (0,o.E7)(a.id,"cancelado")}async function s(e){if(!(0,i.s)())return;let a=[];for(let t of e.items){let e=t.variantSku||(await o.wv(t.productId))?.sku;e&&t.qty>0&&a.push({ref:e,qty:t.qty})}a.length&&(await (0,i.lv)(a)).ok&&await (0,o.AU)(e.id)}}};