function presets(pack){
  const names={radio:['苔绿电台','奶油杏仁','深海信号'],lamp:['陶土暖光','晨间薄荷','暮色花园'],camera:['海岸胶片','旷野手记','玫瑰暗房']};
  const alternates={radio:[['#C3A685','#F1E6CC','#8C674F'],['#536C81','#D5DCD9','#D89D6B']],lamp:[['#8CAD9F','#F3E5C8','#647B6D'],['#8E7590','#DBD3CB','#756774']],camera:[['#7B846A','#DED5BF','#BA8657'],['#956D75','#E2D6CA','#836058']]};
  return [pack.colors,...alternates[pack.id]].map((colors,i)=>({name:names[pack.id][i],colors:[...colors]}));
}
