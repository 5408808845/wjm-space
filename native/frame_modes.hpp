#pragma once
#include <algorithm>
#include <string>

namespace wjm {
// The stored value is the number of extra frames requested. Reserve a separate
// value for dynamic mode so moving an INI between GPUs never enables it by accident.
struct FrameModes {
    static constexpr unsigned Dynamic=100;
    unsigned extra=0;
    bool dynamic=false;
    unsigned normalize(unsigned value)const{
        if(!extra||!value)return 0;
        if(value==Dynamic)return dynamic?Dynamic:1;
        return std::min(value,extra);
    }
    unsigned next(unsigned value)const{
        if(value==Dynamic||!extra)return 0;
        if(value<extra)return value+1;
        return dynamic?Dynamic:0;
    }
    static std::wstring name(unsigned value){
        if(value==0)return L"关闭";
        if(value==Dynamic)return L"动态多帧";
        return std::to_wstring(value+1)+L"×";
    }
};
}
