/* Recording receiver for the pinned Blood WindowHost image ABI only.
 * Build this only in the disposable native fixture alongside real generated
 * App/Loop, using the same symbol-redirection pattern as tests/ui/check.mjs.
 * It is not a renderer and never fabricates output pixels. */
#include <stdint.h>
#include <stddef.h>
#include <string.h>

#define HOST UINT64_C(0xF000000000000010)
#define SLOTS 16u
typedef struct {
  _Alignas(16) float rect[4];
  float clip[4], uv[4];
  uint16_t tint[4];
  uint32_t image, flags;
} ImageInst;
_Static_assert(sizeof(ImageInst)==64,"Blood v0.0.25 ImageInst size");
_Static_assert(offsetof(ImageInst,image)==56 && offsetof(ImageInst,flags)==60,"Blood v0.0.25 ImageInst offsets");
typedef struct {uint64_t id,host,w,h,len;uint8_t bytes[64];uint32_t kind;} Texture;
static Texture slots[SLOTS];
static uint64_t serial,uploads,releases,peak,frames,bad,failed,fail_next;
static ImageInst last;
static float last_effective_clip[4];
static uint64_t last_clip_index;
static uint64_t last_count,last_kind,last_texture,last_host;

static const uint8_t wide[32]={
  255,0,0,255, 255,0,0,255, 0,0,255,255, 0,0,255,255,
  255,0,0,255, 255,0,0,255, 0,0,255,255, 0,0,255,255
};
static const uint8_t tall[32]={
  0,255,0,255, 0,255,0,255, 0,255,0,255, 0,255,0,255,
  255,255,0,255, 255,255,0,255, 255,255,0,255, 255,255,0,255
};
static uint64_t live(void){uint64_t n=0;for(unsigned i=0;i<SLOTS;i++)n+=slots[i].id!=0;return n;}
static Texture *find(uint64_t id){
  if(!id)return 0;
  for(unsigned i=0;i<SLOTS;i++){if(slots[i].id==id)return &slots[i];}
  return 0;
}
uint64_t ui_gallery_image(uint64_t host,uint64_t id,const uint8_t *bytes,uint64_t len,uint64_t w,uint64_t h){
  if(host!=HOST&&host!=HOST+1){bad++;return 0;}
  uploads++;
  if(fail_next){fail_next=0;failed++;return 0;}
  if(!bytes||!w||!h||w>16||h>16||len!=w*h*4||len>64){bad++;return 0;}
  Texture *t=find(id);
  if(id&&(!t||t->host!=host)){bad++;return 0;}
  if(!id){
    for(unsigned i=0;i<SLOTS;i++)if(!slots[i].id){t=&slots[i];break;}
    if(!t){bad++;return 0;}
    id=++serial;
  }
  *t=(Texture){.id=id,.host=host,.w=w,.h=h,.len=len};
  memcpy(t->bytes,bytes,(size_t)len);
  // Do not reject an otherwise safe wrong-source upload: preserve actual
  // unknown kind so independent native assertion can observe the mismatch.
  t->kind=w==4&&h==2&&len==32&&!memcmp(bytes,wide,32)?1u:
          w==2&&h==4&&len==32&&!memcmp(bytes,tall,32)?2u:0u;
  if(live()>peak)peak=live();
  return id;
}
uint64_t ui_gallery_image_release(uint64_t host,uint64_t id){
  Texture *t=find(id);
  if(!t||t->host!=host){bad++;return 0;}
  memset(t,0,sizeof(*t));releases++;return 1;
}
uint64_t ui_gallery_capabilities(void){return 0;}
/* Exact signature adapted from the existing pinned tests/ui/host.c. */
uint64_t ui_gallery_present_frame(uint64_t host,const void *quads,uint64_t nq,
 const void *tris,uint64_t nt,const void *icons,uint64_t ni,
 const void *runs,uint64_t nr,const uint8_t *text,uint64_t nb,
 const void *strokes,uint64_t ns,const void *images,uint64_t nm,
 const void *clips,uint64_t nc,uint64_t flags,uint64_t sidebar){
  (void)quads;(void)nq;(void)tris;(void)nt;(void)icons;(void)ni;
  (void)runs;(void)nr;(void)text;(void)nb;(void)strokes;(void)ns;
  (void)flags;(void)sidebar;
  if(host!=HOST&&host!=HOST+1){bad++;return 0;}
  frames++;last_host=host;last_count=nm;last_texture=last_kind=0;memset(&last,0,sizeof(last));memset(last_effective_clip,0,sizeof(last_effective_clip));last_clip_index=0;
  if(nm&&!images){bad++;return 1;}
  if(nm==1){
    memcpy(&last,images,sizeof(last));last_texture=last.image;
    Texture *t=find(last.image);
    if(!t||t->host!=host)bad++;else last_kind=t->kind;
    /* Blood ClipRect has rect[4] then four radii (32 bytes). */
    if(last.flags & 32u){
      const uint64_t index=last.flags>>16;
      if(!clips||index>=nc)bad++;
      else {memcpy(last_effective_clip,(const uint8_t*)clips+index*32,16);last_clip_index=1;}
    }else memcpy(last_effective_clip,last.clip,16);
  }else if(nm>1)bad++;
  return 1;
}
/* Queried by direct native proof after real Loop.turn returns Ok. */
uint64_t ui_gallery_metric(uint32_t n){
 switch(n){case 0:return live();case 1:return peak;case 2:return uploads;case 3:return releases;
 case 4:return frames;case 5:return last_count;case 6:return last_kind;case 7:return last_texture;
 case 8:return bad;case 9:return failed;case 10:return last.flags;case 11:return last_host;case 12:return last_clip_index;default:return UINT64_MAX;}
}
float ui_gallery_geometry(uint32_t n){
 if(n<4)return last.rect[n];
 if(n<8)return last.clip[n-4];
 if(n<12)return last.uv[n-8];
 if(n<16)return last_effective_clip[n-12];
 return -99999.f;
}
uint64_t ui_gallery_fail_once(void){fail_next=1;return 1;}
