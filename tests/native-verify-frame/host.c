#define ui_checks_a11y_update ui_base_a11y_update
#define ui_checks_set_ime_cursor ui_base_set_ime_cursor
#define ui_checks_present_frame ui_base_present_frame
#include "host-base.c"
#undef ui_checks_a11y_update
#undef ui_checks_set_ime_cursor
#undef ui_checks_present_frame

// 0 AX attempts,1 AX acknowledgements,2 cursor attempts,3 cursor ack,
// 4 frame attempts,5 frame ack,6 attempted frame text/count signature differs,
// 7 acknowledged AX packet contains Count:1,8 acknowledged frame text contains Count:1.
// Counters only for first pretend host, never a user's OS window.
static uint64_t probe[9], first_attempt;
uint32_t ui_probe_reset(uint32_t all) {
  memset(probe,0,sizeof probe);
  first_attempt=0;
  ui_checks_refuse(4,0);
  if (all) {ui_checks_reset(0); ui_checks_ime(4);}
  return 0;
}
uint64_t ui_probe_stat(uint32_t at) {return at<9?probe[at]:UINT64_MAX;}
static int has_count_one(const uint8_t *text,uint64_t n) {
  static const char want[]="Count:1";
  if(n<sizeof want-1) return 0;
  for(uint64_t i=0;i<=n-(sizeof want-1);i++)
    if(!memcmp(text+i,want,sizeof want-1)) return 1;
  return 0;
}
uint64_t ui_checks_a11y_update(uint64_t host,const Node *nodes,uint64_t n,
  const uint64_t *removed,uint64_t nr,const uint8_t *text,uint64_t nt,
  uint64_t focus,uint64_t focus_changed) {
  if(host==FIRST) probe[0]++;
  uint64_t ok=ui_base_a11y_update(host,nodes,n,removed,nr,text,nt,focus,focus_changed);
  if(host==FIRST&&ok) {
    probe[1]++;
    for(uint64_t i=0;i<n;i++) {
      const Node *x=&nodes[i];
      if(x->label_at<=nt&&x->label_len<=nt-x->label_at&&x->label_len==7&&
        !memcmp(text+x->label_at,"Count:1",7)) probe[7]=1;
    }
  }
  return ok;
}
uint64_t ui_checks_set_ime_cursor(uint64_t host,const void *cursor,uint64_t n) {
  if(host==FIRST) probe[2]++;
  uint64_t ok=ui_base_set_ime_cursor(host,cursor,n);
  if(host==FIRST&&ok) probe[3]++;
  return ok;
}
uint64_t ui_checks_present_frame(uint64_t host,const void *quads,uint64_t nq,
  const void *tris,uint64_t nt,const void *icons,uint64_t ni,
  const void *runs,uint64_t nr,const uint8_t *text,uint64_t ntext,
  const void *strokes,uint64_t ns,const void *images,uint64_t nim,
  const void *clips,uint64_t nc,uint64_t flags,uint64_t sidebar) {
  if(host==FIRST) {
    uint64_t sig=hash(SEED,text,ntext);
    uint64_t counts[]={nq,nt,ni,nr,ns,nim,nc,flags,sidebar};
    sig=hash(sig,counts,sizeof counts);
    if(!probe[4]) first_attempt=sig; else if(sig!=first_attempt) probe[6]=1;
    probe[4]++;
  }
  uint64_t ok=ui_base_present_frame(host,quads,nq,tris,nt,icons,ni,runs,nr,text,ntext,
    strokes,ns,images,nim,clips,nc,flags,sidebar);
  if(host==FIRST&&ok) {probe[5]++;if(has_count_one(text,ntext)) probe[8]=1;}
  return ok;
}
