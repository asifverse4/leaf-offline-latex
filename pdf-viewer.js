(function(){
  const container=document.getElementById('pdf-viewer');
  const stage=document.querySelector('.paper-stage');
  let pdfjsPromise=null,loadingTask=null,pdfDocument=null,visibilityObserver=null,resizeObserver=null;
  let pageEntries=[],recordsByPage=new Map(),onSourceJump=null,currentZoom=100,renderVersion=0,lastTouch=0,touchHandledUntil=0;

  function loadPdfJs(){
    if(!pdfjsPromise)pdfjsPromise=import('./vendor/pdfjs/build/pdf.min.mjs').then(pdfjs=>{
      pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/build/pdf.worker.min.mjs',location.href).href;
      return pdfjs;
    });
    return pdfjsPromise;
  }

  function indexRecords(syncMap){
    recordsByPage=new Map();
    for(const record of syncMap?.records||[]){
      if(!Number.isFinite(record.p)||!Number.isFinite(record.x)||!Number.isFinite(record.y)||!record.f||!Number.isFinite(record.l))continue;
      if(!recordsByPage.has(record.p))recordsByPage.set(record.p,[]);
      recordsByPage.get(record.p).push(record);
    }
  }

  function findSource(entry,event){
    const candidates=recordsByPage.get(entry.number);
    if(!candidates?.length||!onSourceJump)return;
    const rect=entry.canvas.getBoundingClientRect();
    const x=Math.max(0,Math.min(entry.viewport.width,event.clientX-rect.left));
    const y=Math.max(0,Math.min(entry.viewport.height,event.clientY-rect.top));
    const [pdfX,pdfY]=entry.viewport.convertToPdfPoint(x,y);
    const pageBox=entry.page.view;
    const targetX=(pdfX-pageBox[0])*65536;
    const targetY=(pageBox[3]-pdfY)*65536;
    let nearest=null,nearestDistance=Infinity;
    for(const record of candidates){
      const dx=record.x-targetX,dy=record.y-targetY;
      const distance=dx*dx+dy*dy;
      if(distance<nearestDistance){nearestDistance=distance;nearest=record}
    }
    if(nearest)onSourceJump(nearest.f,nearest.l);
  }

  function cancelPageRenders(){
    for(const entry of pageEntries){
      try{entry.renderTask?.cancel()}catch{}
    }
  }

  async function renderPage(entry,version){
    if(entry.rendered||version!==renderVersion)return;
    entry.rendered=true;
    const pixelRatio=Math.min(window.devicePixelRatio||1,2);
    entry.canvas.width=Math.ceil(entry.viewport.width*pixelRatio);
    entry.canvas.height=Math.ceil(entry.viewport.height*pixelRatio);
    const context=entry.canvas.getContext('2d',{alpha:false});
    try{
      entry.renderTask=entry.page.render({canvasContext:context,viewport:entry.viewport,transform:pixelRatio===1?null:[pixelRatio,0,0,pixelRatio,0,0]});
      await entry.renderTask.promise;
      if(version===renderVersion)entry.holder.classList.add('rendered');
    }catch(error){
      entry.rendered=false;
      if(error?.name!=='RenderingCancelledException'&&version===renderVersion)entry.holder.querySelector('.pdf-page-placeholder').textContent='This page could not be rendered.';
    }
  }

  async function renderPages(){
    const version=++renderVersion;
    cancelPageRenders();
    visibilityObserver?.disconnect();
    pageEntries=[];
    container.replaceChildren();
    if(!pdfDocument)return;
    const availableWidth=Math.max(220,stage.clientWidth-48);
    const entries=[];
    for(let number=1;number<=pdfDocument.numPages;number++){
      if(version!==renderVersion)return;
      const page=await pdfDocument.getPage(number);
      const base=page.getViewport({scale:1});
      const scale=Math.min(1.6,availableWidth/base.width)*currentZoom/100;
      const viewport=page.getViewport({scale});
      const holder=document.createElement('div');
      holder.className='pdf-page';
      holder.setAttribute('role','button');
      holder.setAttribute('tabindex','0');
      holder.setAttribute('aria-label',`PDF page ${number}. Double-click or double-tap to open its source.`);
      holder.style.width=`${viewport.width}px`;
      holder.style.height=`${viewport.height}px`;
      const canvas=document.createElement('canvas');
      canvas.className='pdf-page-canvas';
      canvas.style.width=`${viewport.width}px`;
      canvas.style.height=`${viewport.height}px`;
      const placeholder=document.createElement('div');
      placeholder.className='pdf-page-placeholder';
      placeholder.textContent=`Page ${number}`;
      holder.append(canvas,placeholder);
      const entry={number,page,viewport,holder,canvas,rendered:false,renderTask:null};
      holder.addEventListener('dblclick',event=>{event.preventDefault();if(Date.now()<touchHandledUntil)return;findSource(entry,event)});
      holder.addEventListener('pointerup',event=>{
        if(event.pointerType!=='touch')return;
        const now=Date.now();
        if(now-lastTouch<420){event.preventDefault();touchHandledUntil=now+450;findSource(entry,event)}
        lastTouch=now;
      });
      holder.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();const bounds=canvas.getBoundingClientRect();findSource(entry,{clientX:bounds.left+bounds.width/2,clientY:bounds.top+bounds.height/2})}});
      container.append(holder);
      entries.push(entry);
    }
    pageEntries=entries;
    if('IntersectionObserver'in window){
      visibilityObserver=new IntersectionObserver(items=>{for(const item of items){if(item.isIntersecting){const entry=pageEntries.find(candidate=>candidate.holder===item.target);if(entry)renderPage(entry,version)}}},{root:stage,rootMargin:'500px 0px'});
      for(const entry of entries)visibilityObserver.observe(entry.holder);
    }else for(const entry of entries)await renderPage(entry,version);
  }

  async function open(data,syncMap,jumpCallback){
    renderVersion++;
    cancelPageRenders();
    visibilityObserver?.disconnect();
    if(loadingTask){try{await loadingTask.destroy()}catch{}loadingTask=null}
    pdfDocument=null;container.replaceChildren();
    onSourceJump=jumpCallback;
    indexRecords(syncMap);
    const pdfjs=await loadPdfJs();
    loadingTask=pdfjs.getDocument({data:new Uint8Array(data),cMapUrl:new URL('./vendor/pdfjs/cmaps/',location.href).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',location.href).href,wasmUrl:new URL('./vendor/pdfjs/wasm/',location.href).href,isEvalSupported:false,enableXfa:false});
    pdfDocument=await loadingTask.promise;
    await renderPages();
    if(resizeObserver)resizeObserver.disconnect();
    resizeObserver=new ResizeObserver(()=>{if(!pdfDocument)return;clearTimeout(resizeObserver.timer);resizeObserver.timer=setTimeout(()=>renderPages(),140)});
    resizeObserver.observe(stage);
    return pdfDocument.numPages;
  }

  function setZoom(value){currentZoom=value;if(pdfDocument)renderPages()}
  function clear(){
    renderVersion++;
    cancelPageRenders();
    visibilityObserver?.disconnect();
    resizeObserver?.disconnect();
    if(loadingTask){const task=loadingTask;loadingTask=null;task.destroy().catch(()=>{})}
    pdfDocument=null;pageEntries=[];recordsByPage.clear();onSourceJump=null;container.replaceChildren();
  }

  window.LeafPdfViewer={open,setZoom,clear};
})();
