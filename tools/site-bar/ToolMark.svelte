<script>
  let { id }=$props()
  const marks=__TOOLS__
</script>
<span aria-hidden="true">
  <img alt="" width="14" height="14" src={marks[id]} />
</span>
<style>
  span { display:inline-flex; align-items:center; justify-content:center; flex:none; line-height:1; }
</style>
