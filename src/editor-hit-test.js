const INF=Infinity;
const finitePair=(x,y)=>Number.isFinite(x)&&Number.isFinite(y);
export function pointSegmentDistance(x,y,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
 const t=length?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/length)):0;
 return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
}
function polylineDistance(x,y,points,closed=false){
 if(!points.length)return INF;
 if(points.length===1)return Math.hypot(x-points[0][0],y-points[0][1]);
 let distance=INF;
 for(let i=1;i<points.length;i++)distance=Math.min(distance,pointSegmentDistance(x,y,points[i-1],points[i]));
 if(closed)distance=Math.min(distance,pointSegmentDistance(x,y,points.at(-1),points[0]));
 return distance;
}
function inPolygon(x,y,points){
 let inside=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j];
  if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }
 return inside;
}
function flattenCubic(a,b,c,d,out,depth=0){
 const flat=Math.max(pointSegmentDistance(b[0],b[1],a,d),pointSegmentDistance(c[0],c[1],a,d));
 if(flat<=.4||depth>=12){out.push(d);return;}
 const mid=(x,y)=>[(x[0]+y[0])/2,(x[1]+y[1])/2];
 const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),abc=mid(ab,bc),bcd=mid(bc,cd),center=mid(abc,bcd);
 flattenCubic(a,ab,abc,center,out,depth+1);flattenCubic(center,bcd,cd,d,out,depth+1);
}
export function flattenNativeLine(line,toScreen){
 const result=[];if(!line||line.length<6)return result;
 let previous=null;
 for(let i=0;i+5<line.length;i+=6){
  if(!finitePair(line[i+4],line[i+5])){previous=null;continue;}
  const end=toScreen(line[i+4],line[i+5]);
  if(!previous)result.push(end);
  else if(finitePair(line[i],line[i+1])&&finitePair(line[i+2],line[i+3]))
   flattenCubic(previous,toScreen(line[i],line[i+1]),toScreen(line[i+2],line[i+3]),end,result);
  else result.push(end);
  previous=end;
 }
 return result;
}
const rectDistance=(r,x,y)=>Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom));
function screenConverter(view){
 const page=view.div,rect=page.getBoundingClientRect(),vp=view.viewport;
 const sx=page.clientWidth/vp.width,sy=page.clientHeight/vp.height;
 const toScreen=(x,y)=>{const pt=vp.convertToViewportPoint(x,y);return[rect.left+page.clientLeft+pt[0]*sx,rect.top+page.clientTop+pt[1]*sy];};
 const a=toScreen(0,0),b=toScreen(1,0),c=toScreen(0,1);
 return{toScreen,units:(Math.hypot(b[0]-a[0],b[1]-a[1])+Math.hypot(c[0]-a[0],c[1]-a[1]))/2};
}
function wordDistance(editor,x,y){
 const container=editor.editorDiv;if(!container?.ownerDocument)return INF;
 const doc=container.ownerDocument,walker=doc.createTreeWalker(container,4),range=doc.createRange();
 let distance=INF,node;
 while((node=walker.nextNode())){
  for(const match of (node.nodeValue||'').matchAll(/\S+/gu)){
   range.setStart(node,match.index);range.setEnd(node,match.index+match[0].length);
   for(const rect of range.getClientRects())if(rect.width>0&&rect.height>0)
    distance=Math.min(distance,rectDistance(rect,x,y));
  }
 }
 return distance;
}
export function measureEditorDistance(editor,pageView,x,y){
 if(!editor||editor.deleted||!editor.div?.isConnected||!editor.parent||!pageView?.viewport)
  return{distance:INF,centerDistance:INF};
 if(editor.editorType==='stamp'){
  const r=editor.div.getBoundingClientRect();
  const distance=rectDistance(r,x,y);
  return{distance,centerDistance:distance};
 }
 if(editor.editorType==='freetext'){const distance=wordDistance(editor,x,y);return{distance,centerDistance:distance};}
 const{toScreen,units}=screenConverter(pageView);
 if(editor.editorType==='ink'){
  const geometry=editor.serializeDraw(true);let distance=INF,hasLine=false;
  for(const line of geometry.lines||[]){const pts=flattenNativeLine(line,toScreen);
   if(pts.length){hasLine=true;distance=Math.min(distance,polylineDistance(x,y,pts));}}
  if(!hasLine)for(const path of geometry.points||[]){
   let previous=null;
   for(let i=0;i+1<path.length;i+=2){
    if(!finitePair(path[i],path[i+1])){previous=null;continue;}
    const point=toScreen(path[i],path[i+1]);
    distance=Math.min(distance,previous?pointSegmentDistance(x,y,previous,point):Math.hypot(x-point[0],y-point[1]));
    previous=point;
   }
  }
  const thickness=Number(editor._drawingOptions?.['stroke-width'])||0;
  return{distance:Math.max(0,distance-thickness*units/2),centerDistance:distance};
 }
 if(editor.editorType==='highlight'){
  const outline=editor._drawOutlines,rect=editor.getPDFRect();
  const quads=outline?.serializeQuadPoints?.(editor.pageTranslation,editor.pageDimensions);
  const shapes=outline?.serialize?.(rect,editor._drawRotation);
  let distance=INF;
  const polygonDistance=points=>inPolygon(x,y,points)?0:polylineDistance(x,y,points,true);
  if(shapes?.outline){const points=flattenNativeLine(shapes.outline,toScreen);if(points.length)distance=polygonDistance(points);}
  else if(quads?.length){for(let i=0;i+7<quads.length;i+=8)
   distance=Math.min(distance,polygonDistance([toScreen(quads[i],quads[i+1]),toScreen(quads[i+2],quads[i+3]),toScreen(quads[i+6],quads[i+7]),toScreen(quads[i+4],quads[i+5]) ]));}
  else if(Array.isArray(shapes)){for(const shape of shapes){const points=[];
   for(let i=0;i+1<shape.length;i+=2)if(finitePair(shape[i],shape[i+1]))points.push(toScreen(shape[i],shape[i+1]));
   if(points.length)distance=Math.min(distance,polygonDistance(points));}}
  return{distance,centerDistance:distance};
 }
 return{distance:INF,centerDistance:INF};
}
export function pickEditorAt({viewer,manager,x,y,tolerance=6,types=['ink','highlight','freetext','stamp']}){
 if(!viewer||!manager)return null;
 const candidates=[];
 const doc=viewer.container?.ownerDocument;
 const orderOf=editor=>{
  const order=doc?.__pdfAnnotationOrder?.getSaveOrder?.(editor)?.order;
  return Number.isFinite(order)?order:Number(editor.div.style.zIndex)||0;
 };
 let index=0;
 for(let pageIndex=0;pageIndex<viewer.pagesCount;pageIndex++){
  const view=viewer.getPageView(pageIndex),page=view?.div;if(!page?.isConnected||!view.viewport)continue;
  const pr=page.getBoundingClientRect();if(x<pr.left||x>pr.right||y<pr.top||y>pr.bottom)continue;
  for(const editor of manager.getEditors(pageIndex)){
   if(editor.deleted||!types.includes(editor.editorType)||!editor.div?.isConnected||!editor.parent)continue;
   const box=editor.div.getBoundingClientRect();if(box.width<=0||box.height<=0||rectDistance(box,x,y)>tolerance+4)continue;
   try{const result=measureEditorDistance(editor,view,x,y);
    if(Number.isFinite(result.distance)&&result.distance<=tolerance)candidates.push({editor,...result,order:orderOf(editor),index:++index});
   }catch(error){console.warn('Move: skipped unreadable geometry',editor.id,error);}
  }
  break;
 }
 candidates.sort((a,b)=>b.order-a.order||a.distance-b.distance||a.centerDistance-b.centerDistance||b.index-a.index);
 return candidates[0]?.editor||null;
}
