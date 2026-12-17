// Kleiner Raymarcher für die Übungsbilder. Aufruf: render szene.txt bild.ppm breite höhe
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <pthread.h>
typedef struct{float x,y,z;}V;
static inline V v(float x,float y,float z){V r={x,y,z};return r;}
static inline V add(V a,V b){return v(a.x+b.x,a.y+b.y,a.z+b.z);}
static inline V sub(V a,V b){return v(a.x-b.x,a.y-b.y,a.z-b.z);}
static inline V mul(V a,float s){return v(a.x*s,a.y*s,a.z*s);}
static inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline V nrm(V a){return mul(a,1/sqrtf(dot(a,a)));}
static inline V crs(V a,V b){return v(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
typedef struct{int t,m,g;V a,b;float p[8];}P; // t0 Kegel, t1 Box, t2 Zylinder längs z
static P pr[400];static int n;static V mat[32];static float gl[32];
static V cam,tgt,bg;static float fov;static int W,H,AA=3;static unsigned char*im;static V Lk;
static inline float prim(const P*q,V p){
  if(q->t==0){V ba=q->b,pa=sub(p,q->a);float h=dot(pa,ba)*q->p[2];h=h<0?0:h>1?1:h;V d=sub(pa,mul(ba,h));return sqrtf(dot(d,d))-(q->p[0]+(q->p[1]-q->p[0])*h);}
  V d=sub(p,q->a);
  if(q->t==1){float c=q->p[4],s=q->p[5],x=fabsf(d.x*c+d.y*s)-q->p[0],y=fabsf(-d.x*s+d.y*c)-q->p[1],z=fabsf(d.z)-q->p[2];
    float X=x>0?x:0,Y=y>0?y:0,Z=z>0?z:0,m=x>y?x:y;m=m>z?m:z;return sqrtf(X*X+Y*Y+Z*Z)+(m<0?m:0)-q->p[3];}
  float r=sqrtf(d.x*d.x+d.y*d.y)-q->p[0],z=fabsf(d.z)-q->p[1];float X=r>0?r:0,Z=z>0?z:0,m=r>z?r:z;return sqrtf(X*X+Z*Z)+(m<0?m:0)-q->p[2];
}
static float map(V p,int*mi){
  float g[4]={9,9,9,9},best=9;int bm=0,bf=0;float bb=9;
  for(int i=0;i<n;i++){float d=prim(pr+i,p);
    if(pr[i].g){int k=pr[i].g;float K=k==1?.04f:.025f,h=K-fabsf(g[k]-d);float mn=g[k]<d?g[k]:d;g[k]=h>0?mn-h*h/(4*K):mn;if(mi&&d<bb){bb=d;bf=pr[i].m;}}
    else if(d<best){best=d;bm=pr[i].m;}}
  float b=g[1]<g[2]?g[1]:g[2];if(g[3]<b)b=g[3];
  if(mi)*mi=b<best?bf:bm;
  return b<best?b:best;
}
static V col(V o,V d){
  float t=.5f,tf=d.y<-1e-4f?-o.y/d.y:1e9;int hit=0,m=0;
  for(int i=0;i<110&&t<9;i++){float q=map(add(o,mul(d,t)),0);if(q<.0006f*t*.5f){hit=1;break;}t+=q*.92f;if(t>tf)break;}
  V p,N,c;float gloss=0;
  if(hit&&t<tf){p=add(o,mul(d,t));map(p,&m);float e=.0012f;
    N=nrm(v(map(v(p.x+e,p.y,p.z),0)-map(v(p.x-e,p.y,p.z),0),map(v(p.x,p.y+e,p.z),0)-map(v(p.x,p.y-e,p.z),0),map(v(p.x,p.y,p.z+e),0)-map(v(p.x,p.y,p.z-e),0)));c=mat[m];gloss=gl[m];
  }else{if(tf>8.5f)return bg;p=add(o,mul(d,tf));N=v(0,1,0);c=bg;hit=0;}
  V s=add(p,mul(N,.006f));float sh=1;
  for(float u=.015f;u<2.6f;){float q=map(add(s,mul(Lk,u)),0);float w=7*q/u;if(w<sh)sh=w;if(sh<.01f){sh=0;break;}u+=q<.015f?.015f:q>.15f?.15f:q;}
  sh=sh*sh*(3-2*sh);
  float ao=0,w=1;for(int i=1;i<=5;i++){float h=.045f*i;ao+=(h-map(add(p,mul(N,h)),0))*w;w*=.72f;}ao=1-1.9f*ao;ao=ao<.15f?.15f:ao>1?1:ao;
  if(!hit){float k=(.70f+.30f*sh)*(.55f+.45f*ao);float f=(tf-5)/3.5f;f=f<0?0:f>1?1:f;k+=(1-k)*f;return mul(c,k);}
  float nl=dot(N,Lk);nl=nl<0?0:nl;float sky=.5f+.5f*N.y;V fl=nrm(v(-.5f,.25f,.8f));float f2=dot(N,fl);f2=f2<0?0:f2;
  float I=.95f*nl*sh+(.36f*sky+.16f)*ao+.22f*f2*ao;V hv=nrm(sub(Lk,d));float sp=dot(N,hv);sp=sp<0?0:powf(sp,38)*gloss*sh;
  float fr=1+dot(N,d);fr=fr<0?0:fr*fr*fr*.16f*ao;
  return add(mul(c,I),v(sp+fr,sp+fr,sp+fr));
}
static float tm(float x){x=x<0?0:x;x=x>.8f?.8f+.2f*(1-expf(-(x-.8f)*5)):x;return powf(x,1/2.2f)*255;}
static int nexty;static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER;
static void*work(void*_){V f=nrm(sub(tgt,cam)),r=nrm(crs(f,v(0,1,0))),u=crs(r,f);float s=tanf(fov*.00872665f);
  for(;;){pthread_mutex_lock(&mu);int y=nexty++;pthread_mutex_unlock(&mu);if(y>=H)return 0;
    for(int x=0;x<W;x++){V a=v(0,0,0);for(int j=0;j<AA*AA;j++){float X=((x+(j%AA+.5f)/AA)/W*2-1)*s*W/H,Y=(1-(y+(j/AA+.5f)/AA)/H*2)*s;V c=col(cam,nrm(add(f,add(mul(r,X),mul(u,Y)))));a=add(a,v(tm(c.x),tm(c.y),tm(c.z)));}
      float k=1.f/(AA*AA);unsigned char*q=im+3*(y*W+x);q[0]=a.x*k+.5f;q[1]=a.y*k+.5f;q[2]=a.z*k+.5f;}}}
int main(int c,char**a){FILE*f=fopen(a[1],"r");W=atoi(a[3]);H=atoi(a[4]);if(c>5)AA=atoi(a[5]);char k;Lk=nrm(v(.35f,1,.62f));
  while(fscanf(f," %c",&k)==1){P*q=pr+n;
    if(k=='C')fscanf(f,"%f%f%f%f%f%f%f",&cam.x,&cam.y,&cam.z,&tgt.x,&tgt.y,&tgt.z,&fov);
    else if(k=='M'){int i;fscanf(f,"%d",&i);fscanf(f,"%f%f%f%f",&mat[i].x,&mat[i].y,&mat[i].z,gl+i);if(!i)bg=mat[0];}
    else if(k=='R'){q->t=0;fscanf(f,"%d%d%f%f%f%f%f%f%f%f",&q->m,&q->g,&q->a.x,&q->a.y,&q->a.z,&q->b.x,&q->b.y,&q->b.z,q->p,q->p+1);q->b=sub(q->b,q->a);q->p[2]=1/(dot(q->b,q->b)+1e-9f);n++;}
    else if(k=='B'){float an;q->t=1;q->g=0;fscanf(f,"%d%f%f%f%f%f%f%f%f",&q->m,&q->a.x,&q->a.y,&q->a.z,&an,q->p,q->p+1,q->p+2,q->p+3);q->p[4]=cosf(an);q->p[5]=sinf(an);for(int i=0;i<3;i++)q->p[i]-=q->p[3];n++;}
    else if(k=='Z'){q->t=2;q->g=0;fscanf(f,"%d%f%f%f%f%f%f",&q->m,&q->a.x,&q->a.y,&q->a.z,q->p,q->p+1,q->p+2);q->p[0]-=q->p[2];q->p[1]-=q->p[2];n++;}}
  im=malloc(W*H*3);pthread_t t[2];for(int i=0;i<2;i++)pthread_create(t+i,0,work,0);for(int i=0;i<2;i++)pthread_join(t[i],0);
  f=fopen(a[2],"wb");fprintf(f,"P6 %d %d 255\n",W,H);fwrite(im,3,W*H,f);fclose(f);}
