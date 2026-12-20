import { pickEditorAt, measureEditorDistance } from "./editor-hit-test.js";
import { t } from "./i18n.js";

export function installStrokeScale({doc,viewer,manager,enabled,getMoveSession,
  cancelMove,finishMove,onChange,notify}) {
  const win=doc.defaultView,touches=new Map();
  let active=null,timer=null,touchBlocked=false,touchTarget=null,destroyed=false;
  const TOUCH_PADDING=30, STICKY_PADDING=96;
  const cleanups=[];
  const listen=(target,type,fn,options)=>{
    if(!target?.addEventListener) return;
    target.addEventListener(type,fn,options);
    cleanups.push(()=>target.removeEventListener(type,fn,options));
  };
  const consume=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
  const inMove=()=>enabled()||doc.documentElement.classList.contains('custom-stroke-move');
  // PDF.js TouchManager listens to TouchEvents separately from PointerEvents.
  // Capture stops its page pinch/pan while our PointerEvents manipulate objects.
  const nativeTouchGuard=event=>{
    if(!inMove())return;
    if(!event.target?.closest?.('#viewerContainer'))return;
    consume(event);
  };
  for(const type of ['touchstart','touchmove','touchend','touchcancel',
    'gesturestart','gesturechange','gestureend']){
    listen(win,type,nativeTouchGuard,{capture:true,passive:false});
  }
  const isText=e=>e.editorType==='freetext';
  const supported=e=>['ink','freetext','stamp'].includes(e.editorType);
  const sizeType=()=>win.pdfjsLib?.AnnotationEditorParamsType?.FREETEXT_SIZE;
  const fontSize=e=>e.propertiesToUpdate?.find(([type])=>type===sizeType())?.[1];
  const snapshot=e=>({x:e.x,y:e.y,width:e.width,height:e.height,
    ...(isText(e)?{fontSize:fontSize(e)}:{})});
  const different=(a,b)=>['x','y','width','height','fontSize'].some(k=>
    Number.isFinite(a[k])&&Number.isFinite(b[k])&&Math.abs(a[k]-b[k])>1e-8);
  const validate=e=>{
    if(!supported(e)||!e.parent||(!isText(e)&&!e.isResizable))
      throw new Error(t("scaleUnsupportedAnnotation"));
    const methods=isText(e)?['drag','updateParams','addCommands','fixAndSetPosition',
      'translationDone','addToAnnotationStorage']:['drag','setDims','fixAndSetPosition',
      '_onResizing','_onResized','addToAnnotationStorage'];
    for(const name of methods)if(typeof e[name]!=='function')
      throw new Error(t("scaleMissingApi", { name }));
    if(isText(e)&&(!Number.isFinite(fontSize(e))||sizeType()===undefined))
      throw new Error(t("scaleFontUnreadable"));
  };
  const previewFont=(editor,size)=>{
    const own=Object.prototype.hasOwnProperty.call(editor,'addCommands');
    const previous=editor.addCommands;
    let command=null;
    editor.addCommands=options=>{
      if(command)throw new Error(t("scaleMultipleCommands"));
      command=options;options.cmd();
    };
    try{
      editor.updateParams(sizeType(),size);
      if(!command)throw new Error(t("scaleNoCommand"));
      return command;
    }catch(error){try{command?.undo?.();}catch{}throw error;}
    finally{if(own)editor.addCommands=previous;else delete editor.addCommands;}
  };
  const setPosition=(editor,state)=>{
    editor.x=state.x;editor.y=state.y;
    editor.fixAndSetPosition();editor.translationDone();editor.addToAnnotationStorage();
  };
  const applyInk=(editor,state,preview)=>{
    editor.x=state.x;editor.y=state.y;editor.width=state.width;editor.height=state.height;
    editor.setDims();editor.fixAndSetPosition();
    if(preview)editor._onResizing();
    else{editor._onResized();editor.addToAnnotationStorage();}
  };
  const restore=(session,state,fontCommand)=>{
    if(isText(session.editor)){fontCommand?.();setPosition(session.editor,state);}
    else applyInk(session.editor,state,false);
  };
  const release=session=>{
    for(const id of session.pointerIds||[]){try{session.capture.releasePointerCapture(id);}catch{}}
  };
  const finish=()=>{
    clearTimeout(timer);timer=null;
    const session=active;if(!session)return;active=null;
    try{
      if(isText(session.editor))session.editor.addToAnnotationStorage();
      else{session.editor._onResized();session.editor.addToAnnotationStorage();}
      const after=snapshot(session.editor);
      if(different(session.before,after)){
        try{session.manager.addCommands({
          cmd:()=>restore(session,after,session.redoFont),
          undo:()=>restore(session,session.before,session.undoFont),mustExec:false,
        });}catch(error){restore(session,session.before,session.undoFont);throw error;}
      }
    }finally{release(session);}
    onChange?.();
  };
  const cancel=()=>{
    clearTimeout(timer);timer=null;
    const session=active;active=null;if(!session)return;
    try{restore(session,session.before,session.undoFont);}finally{release(session);}
  };
  const fail=error=>{
    console.error('Object scale failed', error);
    try{cancel();}catch(rollback){console.error('Failed to restore object scale', rollback);}
    notify(
      t("scaleFailed", {
        error: String(error?.message || error),
      }),
      6000
    );  
  };
  const rectDistance=(r,x,y)=>Math.hypot(
    Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom));
  const nearTarget=(editor,x,y,padding)=>{
    if(!editor||editor.deleted||!editor.parent||!editor.div?.isConnected)return false;
    const page=editor.parent.div.getBoundingClientRect();
    if(x<page.left||x>page.right||y<page.top||y>page.bottom)return false;
    const index=editor.pageIndex??editor.parent.pageIndex;
    const view=viewer().getPageView(index);
    try{return measureEditorDistance(editor,view,x,y).distance<=padding;}
    catch{return false;}
  };
  const find=(x,y,padding=0)=>pickEditorAt({
    viewer:viewer(),manager:manager(),x,y,
    tolerance:padding>0?padding:6,
    types:['ink','freetext','stamp'],
  });
  const pickTouchTarget=(x,y)=>{
    const editor=find(x,y,TOUCH_PADDING);
    if(editor){
      if (editor !== touchTarget) {
        notify(
          t(isText(editor) ? "scaleSelectedText" : "scaleSelectedInk"),
          2200
        );
      }
      touchTarget=editor;
    }
    return editor;
  };
  const begin=(editor,kind)=>{
    validate(editor);
    const m=manager();if(typeof m?.addCommands!=='function')throw new Error(t("scaleUndoUnavailable"));
    editor.drag(0,0);
    const before=snapshot(editor),box=editor.div.getBoundingClientRect();
    const page=editor.parent.div,pr=page.getBoundingClientRect();
    let min=Math.max(8/Math.max(box.width,1),8/Math.max(box.height,1),.05);
    let max=Math.min(8,(pr.width-2*page.clientLeft)/Math.max(box.width,1),
      (pr.height-2*page.clientTop)/Math.max(box.height,1));
    if(isText(editor)){min=Math.max(min,4/before.fontSize);max=Math.min(max,256/before.fontSize);}
    const [pw,ph]=editor.pageDimensions;
    const rotation=((editor.rotation%360)+360)%360;
    const matrix=rotation===90?[0,-pw/ph,ph/pw,0]:rotation===180?[-1,0,0,-1]:
      rotation===270?[0,pw/ph,-ph/pw,0]:[1,0,0,1];
    active={editor,manager:m,kind,before,matrix,factor:1,minFactor:Math.min(min,max),
      maxFactor:max,capture:doc.getElementById('viewerContainer'),pointerIds:[],pinchStarted:false};
    return active;
  };
  const scale=(session,factor)=>{
    factor=Math.max(session.minFactor,Math.min(session.maxFactor,factor));session.factor=factor;
    const old=session.before,[a,b,c,d]=session.matrix;
    const cx=old.x+a*old.width/2+c*old.height/2,cy=old.y+b*old.width/2+d*old.height/2;
    if(isText(session.editor)){
      const editor=session.editor;
      const size=Math.max(4,Math.min(256,Math.round(old.fontSize*factor*10)/10));
      if(Math.abs(size-fontSize(editor))<1e-8)return;
      const command=previewFont(editor,size);
      session.undoFont ||= command.undo;session.redoFont=command.cmd;
      setPosition(editor,{x:cx-a*editor.width/2-c*editor.height/2,
        y:cy-b*editor.width/2-d*editor.height/2});
    }else{
      const width=old.width*factor,height=old.height*factor;
      applyInk(session.editor,{x:cx-a*width/2-c*height/2,
        y:cy-b*width/2-d*height/2,width,height},true);
    }
  };
  listen(win,'wheel',event=>{
    if(destroyed)return;
    // Trackpads may encode pinch as Ctrl+wheel, including over empty page areas.
    if(inMove()&&event.ctrlKey&&event.target?.closest?.('#viewerContainer'))consume(event);
    if(!enabled()||touchBlocked||!event.deltaY)return;
    try{
      const moving=getMoveSession();
      let editor=active?.kind==='wheel'?active.editor:find(event.clientX,event.clientY);
      if(!editor&&moving?.editor&&supported(moving.editor))editor=moving.editor;
      if(!editor)return;consume(event);
      if(moving)finishMove();
      if(active&&(active.kind!=='wheel'||active.editor!==editor))finish();
      const session=active||begin(editor,'wheel');
      const unit=event.deltaMode===1?16:event.deltaMode===2?win.innerHeight:1;
      const step=Math.max(-.22,Math.min(.22,-event.deltaY*unit*.0015));
      scale(session,session.factor*Math.exp(step));
      clearTimeout(timer);timer=setTimeout(()=>{if(destroyed)return;try{finish();}catch(error){fail(error);}},280);
    }catch(error){consume(event);fail(error);}
  },{capture:true,passive:false});
  listen(win,'pointerdown',event=>{
    if(destroyed||event.pointerType!=='touch'||!enabled())return;
    touches.set(event.pointerId,{x:event.clientX,y:event.clientY,editor:pickTouchTarget(event.clientX,event.clientY)});
    if(touchBlocked){consume(event);return;}
    if(touches.size<2)return;
    touchBlocked=true;consume(event);
    try{
      if(active)finish();
      const pair=[...touches.entries()].slice(0,2),moving=getMoveSession();
      const midX=(pair[0][1].x+pair[1][1].x)/2,midY=(pair[0][1].y+pair[1][1].y)/2;
      let editor=pair[0][1].editor;
      if(!editor&&moving?.editor&&supported(moving.editor))editor=moving.editor;
      editor ||= pair[1][1].editor;
      editor ||= find(midX,midY,TOUCH_PADDING);
      if(!editor&&nearTarget(touchTarget,midX,midY,STICKY_PADDING))editor=touchTarget;
      cancelMove();if(!editor)return;
      touchTarget=editor;
      const distance=Math.hypot(pair[1][1].x-pair[0][1].x,pair[1][1].y-pair[0][1].y);
      if(distance<8)return;
      const session=begin(editor,'pinch');
      session.pointerIds=pair.map(([id])=>id);session.distance=distance;
      for(const id of session.pointerIds){try{session.capture.setPointerCapture(id);}catch{}}
    }catch(error){fail(error);}
  },{capture:true,passive:false});
  listen(win,'pointermove',event=>{
    if(destroyed||event.pointerType!=='touch'||!touches.has(event.pointerId))return;
    touches.set(event.pointerId,{...touches.get(event.pointerId),x:event.clientX,y:event.clientY});
    if(!touchBlocked)return;consume(event);
    if(!enabled()){try{cancel();}catch(error){fail(error);}return;}
    const session=active;if(session?.kind!=='pinch')return;
    const a=touches.get(session.pointerIds[0]),b=touches.get(session.pointerIds[1]);if(!a||!b)return;
    const distance=Math.hypot(b.x-a.x,b.y-a.y);
    if(!session.pinchStarted&&Math.abs(distance-session.distance)<4)return;
    session.pinchStarted=true;
    try{scale(session,distance/session.distance);}catch(error){fail(error);}
  },{capture:true,passive:false});
  const endTouch=(event,abort)=>{
    if(destroyed||event.pointerType!=='touch'||!touches.has(event.pointerId))return;
    const blocked=touchBlocked;touches.delete(event.pointerId);if(!blocked)return;consume(event);
    const session=active;
    if(session?.kind==='pinch'&&session.pointerIds.includes(event.pointerId)){
      try{if(abort)cancel();else finish();}catch(error){fail(error);}
    }
    if(!touches.size)touchBlocked=false;
  };
  listen(win,'pointerup',e=>endTouch(e,false),{capture:true,passive:false});
  listen(win,'pointercancel',e=>endTouch(e,true),{capture:true,passive:false});
  listen(win,'lostpointercapture',event=>{
    if(destroyed)return;
    if(active?.kind==='pinch'&&active.pointerIds.includes(event.pointerId)){
      try{cancel();}catch(error){fail(error);}
    }
  },true);
  listen(win,'keydown',event=>{
    if(destroyed||!active)return;
    if(event.key==='Escape'){consume(event);try{cancel();}catch(error){fail(error);}}
    else if((event.ctrlKey||event.metaKey)&&['z','y','s'].includes(event.key.toLowerCase())){
      try{finish();}catch(error){consume(event);fail(error);}
    }
  },{capture:true,passive:false});
  listen(win,'blur',()=>{
    if(destroyed)return;
    try{if(active?.kind==='pinch')cancel();else finish();}catch(error){fail(error);}
    touches.clear();touchBlocked=false;
  });
  listen(doc,'scroll',()=>{if(destroyed)return;try{finish();}catch(error){fail(error);}},true);
  listen(window,'pointerdown',()=>{if(destroyed)return;try{finish();}catch(error){fail(error);}},true);
  const destroy=()=>{
    if(destroyed)return;
    destroyed=true;
    clearTimeout(timer);timer=null;
    try{if(active?.kind==='pinch')cancel();else finish();}catch{}
    touches.clear();touchBlocked=false;touchTarget=null;
    for(const cleanup of cleanups.splice(0).reverse()){try{cleanup();}catch{}}
  };
  listen(win,'pagehide',destroy,{once:true});
  return{flush:finish,cancel,pickTouchTarget,destroy,sync:()=>{
    if(destroyed)return;
    if(!enabled()){
      try{finish();}catch(error){fail(error);}
      touches.clear();touchBlocked=false;touchTarget=null;
    }
  }};
}
