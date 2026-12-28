// The pinned upstream Dawn binary was built with MSVC 14.5x. Provide the
// missing range operations when linking it with the local 14.44 toolchain.
#include <cstdint>
#if _MSC_VER < 1950
template<typename T> static T* dedup(T* a,T* b) noexcept {
    if(a==b)return b;
    T* w=a;
    while(++a!=b)if(*a!=*w){++w;*w=*a;}
    return w+1;
}
template<typename T,bool Max> static const T* locate(const T* a,const T* b) noexcept {
    if(a==b)return b;
    const T* cur=a;
    while(++a!=b)if(Max?*a>*cur:*a<*cur)cur=a;
    return cur;
}
static void reverseRange(uint8_t* a,uint8_t* b)noexcept {
    while(a<b){auto tmp=*a;*a++=*--b;*b=tmp;}
}
extern "C" {
void __stdcall __std_rotate(void* a,void* m,void* b)noexcept{
    reverseRange((uint8_t*)a,(uint8_t*)m);reverseRange((uint8_t*)m,(uint8_t*)b);reverseRange((uint8_t*)a,(uint8_t*)b);
}
void* __stdcall __std_unique_4(void* a,void* b)noexcept{return dedup((uint32_t*)a,(uint32_t*)b);}
void* __stdcall __std_unique_8(void* a,void* b)noexcept{return dedup((uint64_t*)a,(uint64_t*)b);}
const void* __stdcall __std_min_element_4u(const void* a,const void* b)noexcept{return locate<uint32_t,false>((const uint32_t*)a,(const uint32_t*)b);}
const void* __stdcall __std_max_element_4u(const void* a,const void* b)noexcept{return locate<uint32_t,true>((const uint32_t*)a,(const uint32_t*)b);}
const void* __stdcall __std_min_element_8u(const void* a,const void* b)noexcept{return locate<uint64_t,false>((const uint64_t*)a,(const uint64_t*)b);}
}
#endif
