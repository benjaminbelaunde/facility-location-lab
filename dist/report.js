// Render the full study extent, independent of screen size, layer and zoom.
function coverageMap(row, limit, zones, extent, projectPoint) {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 690;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f5f6f1";
  ctx.fillRect(0,0,900,690);
  const [x,y,w,h] = extent;
  const scale = Math.min(850/w,640/h);
  const left = 450 - scale*(x+w/2), top = 345 - scale*(y+h/2);
  ctx.setTransform(scale,0,0,scale,left,top);
  const distances = new Map(row.records.map(r => [r.i,r.d]));
  zones.forEach((t,i) => {
    const d = distances.get(i);
    ctx.fillStyle = d === undefined ? "#e2e5df" : !isFinite(d) ? "#838f99" :
      d <= limit ? "#57b6a3" : "#efa368";
    ctx.fill(new Path2D(t.path),"evenodd");
  });
  ctx.resetTransform();
  ctx.textAlign = "center";
  ctx.font = "bold 25px sans-serif";
  const placed = [];
  row.chosen.forEach((j,i) => {
    const [a,b] = projectPoint(zones[j].x,zones[j].y);
    const px = left+a*scale, py = top+b*scale;
    let cx = px, cy = py;
    // Move labels in crowded clusters and draw a leader to each true location.
    for (let k=0; k<120; k++) {
      if (cx>=23 && cx<=877 && cy>=23 && cy<=667 &&
          placed.every(([u,v]) => Math.hypot(u-cx,v-cy)>46)) break;
      const radius = 50*(1+Math.floor(k/12));
      cx = px + radius*Math.cos(k*Math.PI/6);
      cy = py + radius*Math.sin(k*Math.PI/6);
    }
    placed.push([cx,cy]);
    ctx.beginPath();
    ctx.moveTo(px,py);
    ctx.lineTo(cx,cy);
    ctx.strokeStyle = "#143c3a";
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  placed.forEach(([cx,cy],i) => {
    ctx.beginPath();
    ctx.arc(cx,cy,21,0,2*Math.PI);
    ctx.fillStyle = "#143c3a";
    ctx.fill();
    ctx.strokeStyle = "white";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "white";
    ctx.fillText(String(i+1),cx,cy+8);
  });
  return canvas.toDataURL("image/png");
}

async function makeReport({cfg, rows, index, zones, extent, projectPoint, area, source, metrics, summary, weight}) {
  const {PDFDocument,StandardFonts,rgb} = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle("Facility Location Lab | Network analysis");
  const page = doc.addPage([612,792]);
  page.drawRectangle({x:0,y:0,width:612,height:792,color:rgb(1,1,1)});
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.08,.22,.22), green = rgb(.02,.39,.34), muted = rgb(.29,.37,.37);
  const supported = new Set(regular.getCharacterSet());
  function line(value,x,y,size=10,font=regular,color=ink,width=540) {
    let text = String(value).replace(/\s+/g," ").trim();
    text = Array.from(text, c => supported.has(c.codePointAt(0)) ? c : "?").join("");
    while (font.widthOfTextAtSize(text,size) > width && size > 8) size -= .5;
    if (font.widthOfTextAtSize(text,size) > width) {
      while (font.widthOfTextAtSize(text+"…",size) > width) text = text.slice(0,-1);
      text += "…";
    }
    page.drawText(text,{x,y,size,font,color});
  }
  const row = rows[index];
  const fixed = cfg.locks.length;
  const pct = v => (100*v).toFixed(1)+"%";
  const trip = v => Number.isFinite(v) ? v.toFixed(1)+" "+cfg.metric : "—";
  line("FACILITY LOCATION LAB     /     NETWORK ANALYSIS",36,752,10,bold,green);
  line(new Date().toISOString().slice(0,10),510,752,10,regular,muted);
  line(area,36,718,23,bold);
  line(metrics,36,696,11);
  line([cfg.target ? "Coverage target "+cfg.target+"%" : cfg.objective === "median" ? "P-median" : "Maximum coverage",
    cfg.inbound ? "To facilities" : "From facilities",
    weight == null ? "" : "Total CSV weight "+weight.toLocaleString()].filter(Boolean).join("   ·   "),36,679,10,regular,muted);
  const heading = fixed ? fixed+" existing  +  "+(row.chosen.length-fixed)+" proposed" :
    row.chosen.length+" selected site"+(row.chosen.length===1?"":"s");
  line(heading+"   /   "+pct(row.coverage)+" within target",36,643,17,bold,green);
  line(summary,36,623,10);
  const map = await doc.embedPng(coverageMap(row,cfg.threshold,zones,extent,projectPoint));
  page.drawImage(map,{x:36,y:377,width:300,height:230});
  line("Selected locations",354,589,12,bold);
  row.chosen.forEach((j,i) => {
    const t = zones[j];
    line((i+1)+". "+(fixed ? (i<fixed ? "Existing · " : "New · ") : "")+t.county+" · "+(t.name || t.id),354,568-i*19,10,regular,ink,222);
  });
  ["Within","Beyond","No route","No demand"].forEach((s,i) => {
    const x = 36+[0,63,130,218][i];
    page.drawRectangle({x,y:358,width:9,height:9,color:[rgb(.34,.71,.64),rgb(.94,.64,.41),rgb(.51,.56,.6),rgb(.89,.9,.87)][i]});
    line(s,x+13,358,9);
  });
  line(fixed ? "Expansion vs. current network" : "Layout comparison",36,321,14,bold);
  const columns = [42,106,200,298,390,475];
  ["Sites","Mean","90th percentile","Coverage","Gain","No route"].forEach((s,i)=>line(s,columns[i],299,10,bold,muted));
  rows.forEach((r,i) => {
    const y = 278-i*18;
    if (i===index) page.drawRectangle({x:36,y:y-5,width:540,height:18,color:rgb(.86,.95,.92)});
    const gain = i ? ((r.coverage-rows[fixed ? 0 : i-1].coverage)*100).toFixed(1)+" pp" : "—";
    [fixed && !i ? fixed+" now" : r.chosen.length,trip(r.mean),trip(r.p90),pct(r.coverage),gain,pct(r.unreachable)]
      .forEach((s,j)=>line(s,columns[j],y,10,i===index?bold:regular));
  });
  if (cfg.method === "road" && row.records.some(r => zones[r.i].roadMatch))
    line("Some tracts use nearby connected roads. Travel excludes the offset from the tract reference point.",36,97,9,regular,muted);
  line("Mean travel excludes demand without a modeled route. Gain is coverage change in percentage points vs. " + (fixed ? "the current network." : "the prior layout."),36,82,9,regular,muted);
  line(weight == null ? "Locations represent zone reference points. Results are estimates." :
    "CSV points are aggregated by mapped zone. Travel uses zone reference points, not individual addresses.",36,67,9,regular,muted);
  line(source+(cfg.method==="road"?" · © OpenStreetMap contributors":""),36,44,9,regular,green);
  return doc.save();
}

let pdfReady;
function loadPdf() {
  if (!pdfReady) pdfReady = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = "pdf-lib.js";
    script.onload = resolve;
    script.onerror = () => { pdfReady = null; reject(Error("PDF library unavailable")); };
    document.head.append(script);
  });
  return pdfReady;
}
