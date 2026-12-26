// 빠른 PPO 학습기 (core.js의 PPO와 같은 알고리즘, 신경망 계산만 C)
// 빌드: gcc -O3 -march=native -ffast-math -fopenmp fast.c -o fast -lm
// 실행: ./fast <분> <관측 크기> <출력.bin> [이어할 .bin] [시작 난이도]
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <unistd.h>
#include <time.h>
#include <omp.h>
#define ACT 10
#define OUT 11
#define H1 128
#define H2 96
#define NE 128
#define S 2
#define N (NE*S)
#define T 64
#define M (N*T)
#define MB 1024
int OBS,NP,o1,o2,o3,o4,o5; float *P,*G[2],*m_,*v_; 
typedef struct{float a[H1],b[H2],y[OUT],p[ACT],da[H1],db[H2],dy[OUT];}Net;
static unsigned long long rs=88172645463325252ULL; static float rnd(){rs^=rs<<13;rs^=rs>>7;rs^=rs<<17;return (rs>>40)/16777216.f;}
static float gs(){return sqrtf(-2*logf(rnd()+1e-9f))*cosf(6.2832f*rnd());}
static float fwd(Net*n,const float*x){float*a=n->a,*b=n->b,*y=n->y;
 memcpy(a,P+o1,sizeof n->a);for(int i=0;i<OBS;i++){float v=x[i];if(v!=0){float*w=P+i*H1;for(int j=0;j<H1;j++)a[j]+=v*w[j];}}
 memcpy(b,P+o3,sizeof n->b);for(int i=0;i<H1;i++){if(a[i]>0){float v=a[i],*w=P+o2+i*H2;for(int j=0;j<H2;j++)b[j]+=v*w[j];}else a[i]=0;}
 memcpy(y,P+o5,sizeof n->y);for(int i=0;i<H2;i++){if(b[i]>0){float v=b[i],*w=P+o4+i*OUT;for(int j=0;j<OUT;j++)y[j]+=v*w[j];}else b[i]=0;}
 float mx=-1e9,s=0;for(int j=0;j<ACT;j++)if(y[j]>mx)mx=y[j];for(int j=0;j<ACT;j++)s+=n->p[j]=expf(y[j]-mx);for(int j=0;j<ACT;j++)n->p[j]/=s;return y[ACT];}
static void bwd(Net*n,const float*x,float*g){float*dy=n->dy,*da=n->da,*db=n->db;
 for(int j=0;j<OUT;j++)g[o5+j]+=dy[j];
 for(int i=0;i<H2;i++){db[i]=0;float v=n->b[i];if(v>0){float s=0,*w=P+o4+i*OUT,*q=g+o4+i*OUT;for(int j=0;j<OUT;j++){s+=dy[j]*w[j];q[j]+=v*dy[j];}db[i]=s;}}
 for(int j=0;j<H2;j++)g[o3+j]+=db[j];
 for(int i=0;i<H1;i++){da[i]=0;float v=n->a[i];if(v>0){float s=0,*w=P+o2+i*H2,*q=g+o2+i*H2;for(int j=0;j<H2;j++){s+=db[j]*w[j];q[j]+=v*db[j];}da[i]=s;}}
 for(int j=0;j<H1;j++)g[o1+j]+=da[j];
 for(int i=0;i<OBS;i++){float v=x[i];if(v!=0){float*q=g+i*H1;for(int j=0;j<H1;j++)q[j]+=v*da[j];}}}
static void rd(int f,void*b,size_t n){char*p=b;while(n){ssize_t k=read(f,p,n);if(k<=0)exit(1);p+=k;n-=k;}}
static double now(){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
int main(int c,char**v){double min=atof(v[1])*60;OBS=atoi(v[2]);o1=OBS*H1;o2=o1+H1;o3=o2+H1*H2;o4=o3+H2;o5=o4+H2*OUT;NP=o5+OUT;omp_set_num_threads(2);
 P=calloc(NP,4);m_=calloc(NP,4);v_=calloc(NP,4);G[0]=calloc(NP,4);G[1]=calloc(NP,4);
 int warm=c>4&&strcmp(v[4],"-"); if(warm){FILE*f=fopen(v[4],"rb");if(fread(P,4,NP,f)!=(size_t)NP)return 1;fclose(f);}
 else{for(int i=0;i<o1;i++)P[i]=gs()*.12f;for(int i=o2;i<o3;i++)P[i]=gs()*sqrtf(2.f/H1);for(int i=o4;i<o5;i++)P[i]=gs()*((i-o4)%OUT==ACT?.1f:.01f);}
 int in[S],ou[S];for(int s=0;s<S;s++){int a[2],b[2];if(pipe(a)||pipe(b))return 1;if(!fork()){dup2(a[0],0);dup2(b[1],1);for(int k=3;k<40;k++)close(k);char n[9],sd[9];sprintf(n,"%d",NE);sprintf(sd,"%d",s+1);execlp("node","node","envserver.js",n,sd,c>5?v[5]:"0.05",NULL);_exit(1);}close(a[0]);close(b[1]);in[s]=a[1];ou[s]=b[0];}
 int R=OBS+2;float*rb=malloc(NE*R*4),*X=malloc((size_t)(M+N)*OBS*4),*LP=malloc(M*4),*V=malloc((M+N)*4),*Rw=malloc(M*4),*Ad=malloc(M*4);unsigned char*A=malloc(M),*D=malloc(M);int*ix=malloc(M*4);for(int i=0;i<M;i++)ix[i]=i;
 for(int s=0;s<S;s++){rd(ou[s],rb,NE*R*4);for(int i=0;i<NE;i++)memcpy(X+(size_t)(s*NE+i)*OBS,rb+i*R,OBS*4);}
 double t0=now();long steps=0;int at=0;Net net[2];float lr0=warm?3e-4:7e-4,ga=.99f,la=.95f;
 for(;;){double f=(now()-t0)/min;if(f>=1)break;float lr=lr0*(1-.95f*f),ent=(warm?.006f:.012f)*(1-.8f*f);
  for(int t=0;t<T;t++){for(int i=0;i<N;i++){int k=t*N+i;V[k]=fwd(net,X+(size_t)k*OBS);float r=rnd();int a=0;for(;a<ACT-1;a++){r-=net->p[a];if(r<0)break;}A[k]=a;LP[k]=logf(net->p[a]+1e-9f);}
   for(int s=0;s<S;s++)if(write(in[s],A+t*N+s*NE,NE)!=NE)return 1;
   for(int s=0;s<S;s++){rd(ou[s],rb,NE*R*4);for(int i=0;i<NE;i++){int k=t*N+s*NE+i;memcpy(X+(size_t)(k+N)*OBS,rb+i*R,OBS*4);Rw[k]=rb[i*R+OBS];D[k]=rb[i*R+OBS+1]>0;}}}
  for(int i=0;i<N;i++){V[M+i]=fwd(net,X+(size_t)(M+i)*OBS);float g=0;for(int t=T-1;t>=0;t--){int k=t*N+i;float nd=1-D[k];g=Rw[k]+nd*ga*V[k+N]-V[k]+nd*ga*la*g;Ad[k]=g;}}
  steps+=M;
  for(int ep=0;ep<4;ep++){for(int i=M-1;i>0;i--){int j=rnd()*(i+1);if(j>i)j=i;int q=ix[i];ix[i]=ix[j];ix[j]=q;}
   for(int b=0;b+MB<=M;b+=MB){float mu=0,sd=0;for(int i=0;i<MB;i++)mu+=Ad[ix[b+i]];mu/=MB;for(int i=0;i<MB;i++){float d=Ad[ix[b+i]]-mu;sd+=d*d;}sd=sqrtf(sd/MB)+1e-6f;
    #pragma omp parallel
    {int id=omp_get_thread_num();float*g=G[id];Net*n=net+id;memset(g,0,NP*4);
     #pragma omp for schedule(static)
     for(int i=0;i<MB;i++){int k=ix[b+i],a=A[k];const float*x=X+(size_t)k*OBS;float va=fwd(n,x),*p=n->p,ad=(Ad[k]-mu)/sd,r=expf(logf(p[a]+1e-9f)-LP[k]);int cl=(ad>0&&r>1.2f)||(ad<0&&r<.8f);float H=0;for(int j=0;j<ACT;j++)H-=p[j]*logf(p[j]+1e-9f);float q=cl?0:-ad*r;
      for(int j=0;j<ACT;j++)n->dy[j]=(q*((j==a)-p[j])+ent*p[j]*(logf(p[j]+1e-9f)+H))/MB;n->dy[ACT]=.5f*(va-(V[k]+Ad[k]))/MB;bwd(n,x,g);}}
    at++;float n2=0;for(int i=0;i<NP;i++){G[0][i]+=G[1][i];n2+=G[0][i]*G[0][i];}n2=sqrtf(n2);float cs=n2>.5f?.5f/n2:1,kk=lr*sqrt(1-pow(.999,at))/(1-pow(.9,at));
    for(int i=0;i<NP;i++){float g=G[0][i]*cs;m_[i]=.9f*m_[i]+.1f*g;v_[i]=.999f*v_[i]+.001f*g*g;P[i]-=kk*m_[i]/(sqrtf(v_[i])+1e-7f);}}}
  memcpy(X,X+(size_t)M*OBS,(size_t)N*OBS*4);}
 FILE*f=fopen(v[3],"wb");fwrite(P,4,NP,f);fclose(f);fprintf(stderr,"steps %ld\n",steps);return 0;}
